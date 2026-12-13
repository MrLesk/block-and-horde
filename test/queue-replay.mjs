// Repeat the same delivery schedule without starting browsers or using TURN.
// The fixture contains timings of scripted inputs, no recorded player actions.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { Game, HZ, checksum } from "../src/game.ts";
import { InputBuffer } from "../src/input-buffer.ts";
import { StepDecoder, StepEncoder, markFacingOnly } from "../src/wire.ts";
import { driveCommand, startingWorld } from "./workload.ts";

const round = (n) => +n.toFixed(3);

// A replay has no timing noise. A regression in a single schedule matters
// even if a different schedule improves. Keep the budgets in game units.
const budgets = [
  ["meanWaitMs", "mean queue ms", 5, 0.08],
  ["p95Steps", "p95 steps", 0, 0],
  ["combinedPercent", "combined %", 1, 0.15],
  ["coordinatorKBs", "host step KB/s", 0.25, 0.05],
];

export function replayRegressions(previous, current) {
  assert.equal(previous?.name, current.name, "Missing prior result");
  assert.equal(previous.inputs, current.inputs, "Different input count");
  assert.equal(previous.initialHash, current.initialHash, "Different starting world");
  const issues = [];
  for (const [key, label, floor, fraction] of budgets) {
    const before = previous[key],
      after = current[key];
    assert.ok(
      Number.isFinite(before) && before >= 0 && Number.isFinite(after) && after >= 0,
      "Invalid " + key,
    );
    const ceiling = before + Math.max(floor, fraction * before);
    if (after > ceiling)
      issues.push({ delivery: current.name, metric: label, before, after, ceiling: round(ceiling) });
  }
  return issues;
}

export async function schedules() {
  const content = gunzipSync(await readFile(new URL("./fixtures/queue.json.gz", import.meta.url)));
  const workload = await readFile(new URL("./workload.ts", import.meta.url));
  return {
    digest: createHash("sha256").update(content).update(workload).digest("hex"),
    games: JSON.parse(content),
  };
}

// Each guest starts with a sequence number. Pairs of intervals advance the
// coordinator's receive tick and the guest's scripted control tick. Zero
// means several commands arrived or were sampled on the same game step.
export function replay(trace, Queue = InputBuffer) {
  const { name, players, layout, seed, warmup, seconds, tracks, links } = trace;
  assert.equal(tracks.length, players - 1);
  const game = new Game([], 0, startingWorld(players, seed, layout));
  assert.equal(checksum(game.w), trace.initialHash, "Starting world changed");
  const copy = new Game([], 0, structuredClone(game.w));
  const encoder = new StepEncoder(),
    decoder = new StepDecoder();
  // The trace includes arrival times and the number of coordinator links.
  // For the one forwarded schedule use the same fixed assignment every run.
  const parents = new Map();
  for (let id = links + 2; id <= players; id++) parents.set(id, 2 + ((id - 2) % links));
  const guests = tracks.map(({ first, intervals }, i) => {
    assert.ok(intervals.length && intervals.length % 2 === 0);
    assert.ok(intervals.every((n) => Number.isInteger(n) && n >= 0));
    const arrival = [];
    for (let k = 0, t = 0; k < intervals.length; k += 2) arrival.push((t += intervals[k]));
    return {
      id: i + 2,
      first,
      intervals,
      arrival,
      queue: new Queue(),
      next: 0,
      control: 0,
      last: undefined,
      combined: 0,
    };
  });
  let bytes = 0;
  const waits = [];
  const ticks = (warmup + seconds) * HZ;
  for (let t = 0; t < ticks; t++) {
    const inputs = { 1: driveCommand(t, 1, layout) };
    for (const g of guests) {
      while (g.arrival[g.next] === t) {
        g.control += g.intervals[2 * g.next + 1];
        assert.ok(g.control <= t);
        g.queue.push({ ...driveCommand(g.control, g.id, layout), sample: g.first + g.next++ }, t);
      }
      const command = g.queue.take(t);
      if (!command) continue;
      inputs[g.id] = command;
      if (command.sample === g.last) continue;
      if (t >= warmup * HZ) {
        if (g.last !== undefined) g.combined += command.sample - g.last - 1;
        waits.push(t - g.arrival[command.sample - g.first]);
      }
      g.last = command.sample;
    }
    const skip = t === 0;
    markFacingOnly(game.w, inputs);
    game.step(inputs, skip);
    const seq = game.w.tick;
    const packets = encoder.packets(
      {
        type: "step",
        seq,
        skip,
        inputs,
        hash: seq % 60 === 0 ? checksum(game.w) : undefined,
      },
      parents,
    );
    if (t >= warmup * HZ) for (let id = 2; id < links + 2; id++) bytes += packets.forLink(id).length;
    // Apply the actual game packets to a second copy, including the
    // acknowledgement seen by a guest, and check agreement throughout.
    const step = decoder.decode(packets.forLink(2), 2);
    assert.equal(step.seq, seq);
    assert.equal(step.ack, inputs[2]?.sample);
    copy.step(step.inputs, step.skip);
    if (step.hash !== undefined) assert.equal(checksum(copy.w), step.hash);
  }
  const hash = checksum(game.w);
  assert.equal(checksum(copy.w), hash);
  const inputs = guests.reduce((sum, g) => sum + g.next, 0);
  assert.equal(inputs, trace.inputs);
  assert.ok(guests.every((g) => g.next === g.arrival.length && g.combined >= 0));
  const combined = guests.reduce((sum, g) => sum + g.combined, 0);
  waits.sort((a, b) => a - b);
  return {
    name,
    inputs,
    initialHash: trace.initialHash,
    hash,
    confirmed: waits.length,
    combined,
    meanWaitMs: round((1000 * waits.reduce((sum, t) => sum + t, 0)) / (HZ * waits.length)),
    p95Steps: waits[Math.ceil(waits.length * 0.95) - 1],
    combinedPercent: round((100 * combined) / (combined + waits.length)),
    maxCombined: Math.max(...guests.map((g) => g.combined)),
    coordinatorKBs: round(bytes / seconds / 1000),
    bytesPerLink: round(bytes / links),
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      out: { type: "string" },
      against: { type: "string" },
      gate: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log("npm run bench:queue -- [--out=before.json] [--against=before.json [--gate]]");
    console.log(
      "Replay scripted inputs offline. Compare queue wait, combined inputs and coordinator step bytes.",
    );
    console.log("With --gate any schedule over a budget returns exit code 2.");
    console.table(budgets.map(([, metric, minimum, ratio]) => ({ metric, minimum, percent: ratio * 100 })));
    process.exit(0);
  }
  assert.ok(!values.gate || values.against, "--gate needs --against=previous.json");
  const { games, digest } = await schedules();
  const prior = values.against && JSON.parse(await readFile(values.against, "utf8"));
  if (values.against !== undefined) {
    assert.ok(prior, "Missing prior report");
    assert.equal(prior.digest, digest, "Different delivery schedules or scripted commands");
    assert.equal(prior.results?.length, games.length, "Incomplete replay");
  }
  const results = games.map((g) => replay(g));
  const issues = prior ? results.flatMap((r, i) => replayRegressions(prior.results[i], r)) : [];
  console.table(
    results.map((r, i) => {
      const previous = prior?.results[i];
      const value = (key) => {
        if (!previous) return r[key];
        assert.ok(Number.isFinite(previous[key]), "Missing " + key);
        return previous[key] + " → " + r[key];
      };
      return {
        delivery: r.name,
        inputs: r.inputs,
        "mean queue ms": value("meanWaitMs"),
        "p95 steps": value("p95Steps"),
        "combined %": value("combinedPercent"),
        "most combined per guest": value("maxCombined"),
        "host step KB/s": value("coordinatorKBs"),
      };
    }),
  );
  console.log("Both game copies agreed in every replay. Queue time excludes network and drawing.");
  if (issues.length) {
    console.warn("Queue regressions");
    console.table(issues);
    if (values.gate) process.exitCode = 2;
  } else if (prior) console.log("No replay exceeded its budget.");
  if (values.out) {
    await mkdir(dirname(values.out), { recursive: true });
    await writeFile(values.out, JSON.stringify({ digest, results }, null, 2) + "\n", { flag: "wx" });
  }
}
