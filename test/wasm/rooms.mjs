// Real local WebRTC. This complements the identical-message CPU replay.
// All three runs in a round use the same starting conditions. Scheduling
// is live, so the resulting matches and timing samples can differ.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, promisify } from "node:util";
import { GAME_VERSION } from "../../src/version.ts";
import { OWNER_LIMIT } from "../../src/regions/policy.ts";
import { timingFailures } from "../region-measurements.mjs";
import { modes, order, summarizeRooms } from "./stats.mjs";
import { buildCore } from "./build.mjs";

const { values } = parseArgs({
  options: {
    players: { type: "string", default: "20,100" },
    rounds: { type: "string", default: "3" },
    seconds: { type: "string", default: "8" },
    out: { type: "string" },
  },
});
const sizes = values.players.split(",").map(Number);
const rounds = Number(values.rounds),
  seconds = Number(values.seconds);
assert.ok(sizes.every((n) => Number.isInteger(n) && n >= 8 && n <= 100));
assert.equal(sizes.length, new Set(sizes).size);
assert.ok(Number.isInteger(rounds) && rounds > 0 && rounds <= 30);
assert.ok(Number.isInteger(seconds) && seconds >= 2 && seconds <= 60);
assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "This comparison is local only");
const { info } = await buildCore();
const path = await mkdtemp(join(tmpdir(), "horde-wasm-"));
const report = {
  protocol: GAME_VERSION,
  cpu: cpus()[0].model,
  info,
  sizes,
  rounds,
  seconds,
  measurements: [],
  summary: {},
};
const save = async () => {
  if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + "\n");
};
async function play(players, round, mode) {
  const flags = [
    "--auto",
    "--inline",
    "--instant",
    "--combat",
    "--steady",
    "--players=" + players,
    "--seconds=" + seconds,
    "--rtt=40",
    "--jitter=6",
    "--render=10",
    "--group=8",
    "--browsers=" + (players > OWNER_LIMIT ? 5 : 1),
  ];
  if (mode !== "ts") flags.push("--wasm=" + mode);
  const output = join(path, "room.json");
  const attempts = join(path, "samples.jsonl");
  const row = { players, round, mode, flags };
  console.log("Playing", players, round, mode);
  try {
    await promisify(execFile)(
      process.execPath,
      ["test/regions-browser.mjs", ...flags, "--out=" + output, "--attempts=" + attempts],
      { maxBuffer: 4_000_000, timeout: 140_000 },
    );
    const trial = JSON.parse(await readFile(output, "utf8"));
    assert.equal(trial.kind, "local-webrtc");
    assert.equal(trial.protocol, GAME_VERSION);
    assert.equal(trial.wasm?.mode ?? "ts", mode);
    if (trial.wasm) {
      assert.equal(trial.wasm.info.sha256, info.sha256);
      assert.equal(trial.wasm.owners.length, trial.summary.areas);
    }
    assert.equal(trial.snapshots[0].players, players);
    const sum = (key) => trial.map.regions.reduce((n, r) => n + r[key], 0);
    row.snapshot = {
      ...trial.snapshots[0],
      shots: sum("shots"),
      crossings: sum("crossings"),
      copies: sum("copies"),
    };
    assert.ok(row.snapshot.shots > 0);
    const version = trial.browser + " " + trial.version;
    assert.equal(version, (report.browser ??= version));
    row.stats = trial.summary;
    row.failures = timingFailures(trial.summary);
    console.log(
      "Tps",
      row.stats.tps[0],
      "median player",
      row.stats.ackP95[1],
      "ms, worst",
      row.stats.ackP95[3],
      "ms",
      row.failures,
    );
  } catch (error) {
    // Retain a diagnostic sample if a later consistency check failed.
    row.error = error.message.split("\n")[0].split("--out=")[0];
    const sample = await readFile(attempts, "utf8").catch(() => "");
    if (sample.trim()) row.diagnostic = JSON.parse(sample.trim().split("\n").at(-1)).summary;
    console.error(error.stderr?.slice(0, 750) ?? row.error);
    throw error;
  } finally {
    report.measurements.push(row);
    await save();
    await rm(attempts, { force: true });
  }
}

try {
  for (let r = 0; r < rounds; r++)
    for (const n of sizes) for (const i of order[r % order.length]) await play(n, r + 1, modes[i]);
  report.summary = summarizeRooms(report);
  for (const n of sizes) {
    console.log(n, "players");
    console.table(report.summary[n]);
  }
  await save();
} finally {
  await rm(path, { recursive: true, force: true });
}
