// Compare equivalent native Bun executables, one with the normal JIT and
// the other with the experimental ahead-of-time compiler. No browser, no
// server and no change to the installed runtime or the production build.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { GAME_VERSION } from "../../src/version.ts";
import { buildCore } from "./build.mjs";
import { fixtures } from "./record.mjs";
import { modes, order, median, simulationSummary, paired } from "./stats.mjs";

const { values } = parseArgs({
  options: {
    bun: { type: "string", default: "bun" },
    rounds: { type: "string", default: "6" },
    warmups: { type: "string", default: "3" },
    samples: { type: "string", default: "5" },
    large: { type: "boolean", default: false },
    kernel: { type: "boolean", default: false },
    out: { type: "string" },
  },
});
const rounds = +values.rounds,
  warmups = +values.warmups,
  samples = +values.samples;
for (const n of [rounds, warmups, samples]) assert.ok(Number.isInteger(n) && n > 0 && n <= 60);
const env = { ...process.env, BUN_CRASH_REPORTER_URL: "", DO_NOT_TRACK: "1", BUN_CONFIG_NO_INSTALL: "1" };
const exec = (file, args, options = {}) =>
  execFileSync(file, args, { env, encoding: "utf8", timeout: 180_000, maxBuffer: 8_000_000, ...options });
const bun = exec(values.bun, ["--revision"]).trim();
if (!/--aot\b/.test(exec(values.bun, ["build", "--help"])))
  throw Error("Bun " + bun + " lacks the AOT compiler. See docs/wasm.md for an isolated --bun=path setup.");
const { info } = await buildCore();
const directory = await mkdtemp(join(tmpdir(), "horde-bun-"));
const builds = ["jit", "aot"];
const engines = {};
const binaries = {};
const report = {
  protocol: GAME_VERSION,
  platform: process.platform,
  arch: process.arch,
  cpu: cpus()[0].model,
  node: process.version,
  bun,
  info,
  rounds,
  warmups,
  samples,
  units: "Native executable. Wall milliseconds per step. Positive savings mean faster.",
  engines,
  order: [],
  captures: {},
  copies: {},
  comparisons: {},
};
const save = async () => {
  if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + "\n");
};
try {
  for (const kind of builds) {
    const binary = join(directory, kind + (process.platform === "win32" ? ".exe" : ""));
    const flags = [
      "build",
      "--compile",
      ...(kind === "aot" ? ["--aot"] : []),
      "--no-compile-autoload-dotenv",
      values.kernel ? "test/wasm/bun-kernel.mjs" : "test/wasm/bun-entry.mjs",
    ];
    console.log("Building", kind, bun);
    exec(values.bun, [...flags, "--outfile", binary], { stdio: "inherit" });
    binaries[kind] = binary;
    engines[kind] = { version: bun, flags, bytes: (await stat(binary)).size, trials: [], summary: {} };
  }
  if (values.kernel) await compareSearches();
  else await compareGames();
} finally {
  await rm(directory, { recursive: true, force: true });
}

function run(kind, mode, names, warmups, samples) {
  const options = JSON.stringify({ mode, names, samples, warmups, directory });
  const data = JSON.parse(exec(binaries[kind], [options], { cwd: directory }));
  assert.equal(data.digest, info.sha256);
  assert.ok(bun.includes(data.revision.slice(0, 8)));
  assert.deepEqual(Object.keys(data.results), names);
  return data.results;
}
async function compareSearches() {
  report.units = "Milliseconds for one pair of direct and detour searches. Positive savings mean faster.";
  let expected;
  for (let r = 0; r < rounds; r++) {
    const sequence = r % 2 ? builds.slice().reverse() : builds;
    report.order.push(sequence);
    for (const kind of sequence) {
      const {
        kernel: { queries, result, msPerStep },
      } = run(kind, "paths", ["kernel"], warmups, samples);
      assert.equal(queries, 384);
      assert.equal(result, (expected ??= result));
      assert.equal(msPerStep.length, samples);
      assert.ok(msPerStep.every((x) => Number.isFinite(x) && x > 0));
      engines[kind].trials.push({ queries, msPerStep, median: median(msPerStep) });
    }
  }
  const times = (kind) => engines[kind].trials.map((t) => t.median);
  for (const kind of builds) engines[kind].summary = { ms: median(times(kind)) };
  report.comparisons.kernel = paired(times("jit"), times("aot"));
  console.log(
    "WASM search µs",
    "JIT",
    median(times("jit")) * 1000,
    "AOT",
    median(times("aot")) * 1000,
    report.comparisons.kernel,
  );
  await save();
}

async function compareGames() {
  // Check that the binaries can instantiate precisely the Rust module we
  // built, and can complete identical work, before recording large matches.
  const quick = builds.map((kind) => run(kind, "horde", ["routes", "horde"], 1, 1));
  for (const k of ["horde", "routes"]) {
    assert.equal(quick[0][k].result, quick[1][k].result);
    assert.deepEqual(quick[0][k].audit, quick[1][k].audit);
  }
  const names = [];
  for (const large of values.large ? [false, true] : [false]) {
    const { names: tasks, captures, tapes } = fixtures(large);
    names.push(...tasks);
    Object.assign(report.captures, captures);
    for (const [key, text] of Object.entries(tapes)) await writeFile(join(directory, key + ".json"), text);
  }
  const verified = {};
  for (let r = 0; r < rounds; r++) {
    const tasks = names.slice(r % names.length).concat(names.slice(0, r % names.length));
    const sequence = [];
    report.order.push(sequence);
    for (const kind of builds) engines[kind].trials.push({});
    for (const index of order[r % order.length]) {
      const mode = modes[index];
      // Adjacent pairs use the same Rust mode and input order. Alternate
      // which executable goes first within each pair on every round.
      for (const kind of (r + index) % 2 ? builds.slice().reverse() : builds) {
        sequence.push(kind + "." + mode);
        const results = run(kind, mode, tasks, warmups, samples);
        const row = {};
        for (const k of names) {
          const { result, audit, msPerStep } = results[k];
          assert.equal(result, (verified[k] ??= result), "Different final state " + k);
          assert.equal(msPerStep.length, samples);
          assert.ok(msPerStep.every((x) => Number.isFinite(x) && x > 0));
          if (audit) {
            assert.deepEqual(audit, (report.copies[mode + "." + k] ??= audit));
            if (mode === "horde" && report.captures[k])
              assert.equal(audit.actors, report.captures[k].decisions);
          }
          row[k] = { msPerStep, median: median(msPerStep) };
        }
        engines[kind].trials[r][mode] = row;
        console.log(
          r + 1,
          kind,
          mode,
          "µs",
          names.map((k) => Math.round(row[k].median * 10000) / 10).join(" "),
        );
        await save();
      }
    }
  }
  for (const b of builds) engines[b].summary = simulationSummary(engines[b].trials, names);
  for (const k of names) {
    const comparisons = (report.comparisons[k] = {});
    for (const mode of modes) {
      const times = (kind) => engines[kind].trials.map((r) => r[mode][k].median);
      comparisons[mode] = paired(times("jit"), times("aot"));
    }
  }
  console.log("AOT time saved against JIT, per simulation mode", JSON.stringify(report.comparisons));
  await save();
}
