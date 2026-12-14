// Build an offline comparison from completed runs. Disallow mixed binaries,
// different workloads, missing rounds and unreported timing failures.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { timingFailures } from "../region-measurements.mjs";
import { modes, median, order, paired, summarizeRooms } from "./stats.mjs";

function replayTimes(core, names, allowed = ["chromium", "webkit", "firefox"]) {
  const replay = {};
  for (const [browser, engine] of Object.entries(core.engines)) {
    assert.ok(allowed.includes(browser));
    assert.equal(engine.trials.length, core.rounds);
    for (const [i, trial] of engine.trials.entries()) {
      assert.deepEqual(
        Object.keys(trial),
        order[i % order.length].map((m) => modes[m]),
      );
    }
    const rows = {};
    for (const name of names) {
      rows[name] = modes.map((mode) =>
        engine.trials.map((trial) => {
          const data = trial[mode][name];
          assert.equal(data.msPerStep.length, core.samples);
          assert.ok(data.msPerStep.every((x) => Number.isFinite(x) && x > 0));
          assert.equal(median(data.msPerStep), data.median);
          return data.median * 1000;
        }),
      );
      for (const [i, mode] of modes.entries()) {
        const deltas = engine.trials.map((t) => 100 * (1 - t[mode][name].median / t.ts[name].median));
        assert.ok(Math.abs(engine.summary[name].ms[mode] * 1000 - median(rows[name][i])) < 1e-8);
        if (i)
          assert.deepEqual(engine.summary[name][mode], {
            savedPct: +median(deltas).toFixed(2) || 0,
            wins: deltas.filter((x) => x > 0).length,
          });
      }
    }
    replay[browser] = { version: engine.version, rows };
  }
  assert.ok(Object.keys(replay).length);
  for (const name of names.filter((k) => k !== "routes" && k !== "horde")) {
    const meta = core.captures[name];
    assert.equal(core.copies["horde." + name].actors, meta.decisions);
    assert.ok(meta.outputs > 0 && meta.frames > 0);
  }
  return replay;
}

const settings = ["protocol", "cpu", "arch", "platform", "info", "samples", "warmups", "rounds"];

function searchComparison(kernel, bun) {
  for (const key of [...settings, "bun"])
    assert.deepEqual(kernel[key], bun[key], key + " differs for the WASM search");
  const values = {};
  for (const kind of ["jit", "aot"]) {
    const engine = kernel.engines[kind];
    assert.equal(engine.flags.includes("--aot"), kind === "aot");
    assert.equal(engine.trials.length, kernel.rounds);
    values[kind] = engine.trials.map(({ queries, msPerStep, median: time }, r) => {
      assert.deepEqual(kernel.order[r], r % 2 ? ["aot", "jit"] : ["jit", "aot"]);
      assert.equal(queries, 384);
      assert.equal(msPerStep.length, kernel.samples);
      assert.ok(msPerStep.every((x) => Number.isFinite(x) && x > 0));
      assert.equal(median(msPerStep), time);
      return time;
    });
    assert.equal(engine.summary.ms, median(values[kind]));
  }
  const change = paired(values.jit, values.aot);
  assert.deepEqual(kernel.comparisons.kernel, change);
  return { jit: median(values.jit) * 1000, aot: median(values.aot) * 1000, ...change };
}

function nativeComparison(bun, core, scale, kernel) {
  for (const key of settings) assert.deepEqual(core[key], bun[key], key + " differs for the Bun replay");
  const captures = { ...core.captures, ...scale?.captures };
  assert.deepEqual(bun.captures, captures);
  assert.deepEqual(bun.copies, { ...core.copies, ...scale?.copies });
  const names = ["routes", "horde", ...Object.keys(captures)];
  const engines = replayTimes(bun, names, ["jit", "aot"]);
  for (const kind of ["jit", "aot"]) {
    const engine = bun.engines[kind];
    assert.equal(engine.version, bun.bun);
    assert.ok(engine.flags.includes("--compile") && engine.bytes > 0);
    assert.equal(engine.flags.includes("--aot"), kind === "aot");
  }
  assert.equal(bun.order.length, bun.rounds);
  for (const [r, sequence] of bun.order.entries()) {
    const expected = order[r % order.length].flatMap((index) => {
      const pair = (r + index) % 2 ? ["aot", "jit"] : ["jit", "aot"];
      return pair.map((kind) => kind + "." + modes[index]);
    });
    assert.deepEqual(sequence, expected);
  }
  const metrics = {};
  for (const name of names) {
    metrics[name] = modes.map((mode, i) => {
      const times = (kind) => bun.engines[kind].trials.map((t) => t[mode][name].median);
      const change = paired(times("jit"), times("aot"));
      assert.deepEqual(bun.comparisons[name][mode], change);
      return {
        jit: median(engines.jit.rows[name][i]),
        aot: median(engines.aot.rows[name][i]),
        pairs: engines.jit.rows[name][i].map((jit, r) => [jit, engines.aot.rows[name][i][r]]),
        ...change,
      };
    });
  }
  return { version: bun.bun, metrics, ...(kernel && { search: searchComparison(kernel, bun) }) };
}

export function summarize(core, rooms, scale, bun, kernel) {
  assert.ok(!kernel || bun, "Specify the Bun game comparison with the search comparison");
  assert.equal(core.protocol, rooms.protocol);
  assert.equal(core.cpu, rooms.cpu);
  assert.deepEqual(core.info, rooms.info);
  for (const n of [core.rounds, core.samples, core.warmups, rooms.rounds, rooms.seconds])
    assert.ok(Number.isInteger(n) && n > 0);
  const replay = replayTimes(core, ["routes", "horde", "team", "split", "crowd", "traffic"]);
  if (scale) {
    for (const key of settings)
      assert.deepEqual(core[key], scale[key], key + " differs for the 1,000-player replay");
    const large = replayTimes(scale, ["largeSplit", "largeCrowd", "largeTraffic"]);
    assert.deepEqual(Object.keys(large).sort(), Object.keys(replay).sort());
    for (const [name, engine] of Object.entries(large)) {
      assert.equal(engine.version, replay[name].version);
      Object.assign(replay[name].rows, engine.rows);
    }
    for (const c of Object.values(scale.captures)) {
      assert.equal(c.players, 1000);
      assert.equal(c.areas, 100);
    }
  }
  const rtc = {};
  assert.ok(rooms.sizes.length && new Set(rooms.sizes).size === rooms.sizes.length);
  assert.equal(rooms.measurements.length, rooms.sizes.length * rooms.rounds * modes.length);
  for (const players of rooms.sizes) {
    const group = rooms.measurements.filter((s) => s.players === players);
    const expected = Array.from({ length: rooms.rounds }, (_, i) =>
      order[i % order.length].map((m) => modes[m]),
    );
    assert.deepEqual(
      group.map((r) => r.mode),
      expected.flat(),
    );
    rtc[players] = modes.map((mode) => {
      const rows = group.filter((t) => t.mode === mode);
      assert.equal(rows.length, rooms.rounds);
      return rows.map(({ stats, failures, round, snapshot }, i) => {
        assert.equal(round, i + 1);
        assert.equal(snapshot.players, players);
        assert.equal(stats.players, players);
        assert.equal(stats.visible, Math.min(10, players));
        assert.equal(stats.areas, snapshot.regions);
        assert.ok(snapshot.shots > 0 && snapshot.copies > 0);
        assert.equal(stats.ackP95.length, 4);
        assert.equal(stats.frameP95.length, 2);
        assert.equal(stats.tps.length, 3);
        assert.ok(
          [...stats.ackP95, ...stats.frameP95, ...stats.tps].every((x) => Number.isFinite(x) && x >= 0),
        );
        assert.equal(stats.seconds, rooms.seconds);
        assert.equal(stats.rtt, 40);
        assert.equal(stats.jitter, 6);
        assert.equal(stats.stall, 0);
        assert.equal(stats.mode, "split");
        assert.deepEqual(failures, timingFailures(stats));
        return {
          typical: stats.ackP95[1],
          slow: stats.ackP95[3],
          frame: stats.frameP95[1],
          minRate: stats.tps[0],
          failures,
        };
      });
    });
  }
  assert.deepEqual(rooms.summary, summarizeRooms(rooms));
  return {
    version: core.protocol,
    cpu: core.cpu,
    replay,
    rtc,
    browser: rooms.browser,
    sizes: rooms.sizes,
    seconds: rooms.seconds,
    samples: core.samples,
    warmups: core.warmups,
    rounds: core.rounds,
    games: rooms.rounds,
    captures: { ...core.captures, ...scale?.captures },
    ...(bun && { native: nativeComparison(bun, core, scale, kernel) }),
  };
}

export async function renderReport(core, rooms, scale, bun, kernel) {
  const values = summarize(core, rooms, scale, bun, kernel);
  const dir = "node_modules/@fontsource/jersey-10/";
  const [template, font, license] = await Promise.all([
    readFile(new URL("report.html", import.meta.url), "utf8"),
    readFile(dir + "files/jersey-10-latin-400-normal.woff2"),
    readFile(dir + "LICENSE", "utf8"),
  ]);
  return template
    .replace("FONT_DATA", () => font.toString("base64"))
    .replace("FONT_LICENSE", () => license.replaceAll("--", "=="))
    .replace("MEASUREMENTS", () => JSON.stringify(values).replaceAll("<", "\\u003c"));
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      core: { type: "string" },
      scale: { type: "string" },
      bun: { type: "string" },
      kernel: { type: "string" },
      rooms: { type: "string", default: "docs/benchmarks/wasm-rooms.json" },
      out: { type: "string", default: "wasm-report.html" },
    },
  });
  const read = async (p) => JSON.parse(await readFile(p, "utf8"));
  const scale = values.scale ?? (values.core ? undefined : "docs/benchmarks/wasm-scale.json");
  const bun = values.bun ?? (values.core ? undefined : "docs/benchmarks/wasm-bun.json");
  const kernel = values.kernel ?? (values.core ? undefined : "docs/benchmarks/wasm-kernel.json");
  const result = await renderReport(
    await read(values.core ?? "docs/benchmarks/wasm-core.json"),
    await read(values.rooms),
    scale && (await read(scale)),
    bun && (await read(bun)),
    kernel && (await read(kernel)),
  );
  await writeFile(values.out, result);
  console.log("Created", values.out);
}
