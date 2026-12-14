// Compare the current co-op engine with test-only historical baselines.
// Each run uses fresh browser processes, one workload at a time.
// The host and the game leader can be different players. Score a matched
// set of ordinary clients as well as each role and the room as a whole.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cpus, tmpdir } from "node:os";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { DIRECT_LINKS } from "../src/session.ts";
import { OWNER_LIMIT } from "../src/regions/policy.ts";

const run = promisify(execFile);
const script = fileURLToPath(new URL("regions-browser.mjs", import.meta.url));
const options = Object.fromEntries(
  process.argv.slice(2).map((s) => {
    const [key, value] = s.split("=");
    assert.ok(
      [
        "--players",
        "--rounds",
        "--seconds",
        "--warm",
        "--rtt",
        "--jitter",
        "--layout",
        "--render",
        "--links",
        "--group",
        "--cohost",
        "--browsers",
        "--models",
        "--out",
      ].includes(key) && value,
      "Unknown argument " + s,
    );
    return [key.slice(2), value];
  }),
);
const count = Number(options.players ?? 10);
const {
  rounds = "2",
  models = count <= OWNER_LIMIT ? "owner,planner,first,areas" : "owner,planner,areas",
  out,
  ...custom
} = options;
const modes = models.split(",");
assert.ok(
  modes.every((m) => ["owner", "planner", "areas", "first", "inline", "worker"].includes(m)) &&
    new Set(modes).size === modes.length &&
    modes.length > 1,
);
assert.ok(Number.isInteger(+rounds) && +rounds > 0 && +rounds <= 12);
const settings = {
  players: count,
  seconds: 8,
  warm: 330,
  rtt: 40,
  jitter: 6,
  layout: "split",
  render: Math.min(count, 10),
  links: DIRECT_LINKS,
  group: 12,
  cohost: count >= 50 ? 6 : 2,
  browsers: count >= 50 ? 4 : 1,
};
for (const [k, v] of Object.entries(custom)) settings[k] = k === "layout" ? v : Number(v);
assert.ok(Number.isInteger(settings.warm) && settings.warm >= 60 && settings.warm < 4500);
assert.ok(!process.env.BROWSER || process.env.BROWSER === "chromium");
const flags = ["--combat", "--instant", ...Object.entries(settings).map(([k, v]) => "--" + k + "=" + v)];
const units = {
  setup:
    "Local Chromium with real WebRTC. New processes per run. Timed after warm-up, before pause and verification. Same starting world, bot policy and network settings. Play proceeds live and can diverge.",
  models:
    "inline and worker use the standard room size thresholds and differ only in where the coordinator runs. owner = original full copies with room owner ordering. planner = earlier delegated leader with shared zombie planning. areas = independent areas, replicated saves and partial views. first = one region running on the room owner with the same saves and views.",
  matched:
    "Same player numbers within each round, excluding anyone serving as room owner, game leader, area owner or standby in any of its runs.",
  p95: "95th percentile for each participant, then min, median, 95th percentile and max across participants. Lower median for even sample sizes. Headline numbers use the median across rounds.",
  confirmation:
    "Milliseconds from local submission to a confirmed input of that sequence. Coalesced inputs counted separately. Local prediction is earlier.",
  frames: "Animation frame intervals in ms on rendered pages.",
  network:
    "Decimal KB/s of application payload sent across physical data channels including forwarded copies. WebRTC and IP overhead excluded.",
  cpu: "CPU ms per simulated tick summed across Chromium processes on one machine, including rendering and test traffic. Excludes Node and the OS. pageTaskMs is renderer main-thread task time in ms per second.",
  rows: "ticks, updates, samples, acks, packets per second. elapsed in ms. sent and received in KB/s. active at start and end, kills, planned, pending and combined are counts.",
};
const decimal = (x) => Math.round(x * 100) / 100;
function median(series) {
  const values = series.slice().sort((a, b) => a - b);
  assert.ok(values.length && values.every(Number.isFinite));
  return decimal((values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2);
}
function matched(trials) {
  const busy = new Set(
    trials.flatMap((t) => t.rows.filter((r) => r.owner || r.work >= 0 || r.backupOnly).map((r) => r.id)),
  );
  const ids = trials[0].rows.map((r) => r.id).filter((id) => !busy.has(id));
  assert.ok(ids.length > 0);
  for (const t of trials) {
    const rows = t.rows.filter((r) => ids.includes(r.id));
    assert.equal(rows.length, ids.length);
    const get = (k) => median(rows.map((r) => r[k]));
    t.matched = {
      ids,
      ackP50: get("ackP50"),
      ackP95: get("ackP95"),
      clientDownKB: get("received"),
      actors: get("actors"),
      clientControls: get("samples"),
      clientReplies: get("acks"),
    };
  }
}
const directory = await mkdtemp(join(tmpdir(), "block-and-horde-"));
const trials = [];
const versions = new Set();
let protocol;
try {
  for (let i = 0; i < +rounds; i++) {
    const round = [];
    for (const model of i % 2 ? [...modes].reverse() : modes) {
      const result = join(directory, model + ".json");
      console.log("Run", i + 1, model, flags.join(" "));
      const location = model === "inline" || model === "worker";
      const trial = location ? (count <= OWNER_LIMIT ? "first" : "areas") : model;
      const mode = location ? ["--auto", ...(model === "inline" ? ["--inline"] : [])] : [];
      try {
        await run(process.execPath, [script, "--trial=" + trial, "--out=" + result, ...flags, ...mode], {
          maxBuffer: 6e6,
          timeout: (180 + settings.seconds) * 1000,
        });
      } catch (e) {
        console.error(
          e.stdout?.slice(-1700),
          e.stderr
            ?.split("\n")
            .filter((l) => !l.startsWith("BROWSER"))
            .join("\n")
            .slice(-1800),
        );
        throw new Error("Unverified run for " + model + " in round " + (i + 1));
      }
      const report = JSON.parse(await readFile(result, "utf8"));
      versions.add(report.version);
      protocol ??= report.protocol;
      assert.equal(protocol, report.protocol);
      assert.equal(versions.size, 1);
      const t = { round: i + 1, ...report.trial };
      assert.equal(t.summary.model, trial);
      if (location) {
        assert.ok(
          t.rows.every((r) => r.background === (model === "worker" && (r.work >= 0 || r.backupOnly))),
        );
        t.summary.model = model;
      }
      round.push(t);
      console.log("PASS", model, JSON.stringify(t.summary));
    }
    matched(round);
    trials.push(...round);
  }
} finally {
  await rm(directory, { force: true, recursive: true });
}
const summary = modes.map((model) => {
  const runs = trials.filter((t) => t.summary.model === model);
  const value = (f) => median(runs.map((t) => f(t.summary, t.matched, t.rows)));
  return {
    model,
    tps: value((s) => s.tps.median),
    allAckP95: value((s) => s.ackP95.median),
    matchedAckP95: value((s, m) => m.ackP95),
    matchedDownKB: value((s, m) => m.clientDownKB),
    perClientActors: value((s, m) => m.actors),
    roomKB: value((s) => s.networkKB),
    peakKB: value((s) => s.peakKB),
    ownerKB: value((s) => s.ownerKB),
    cpuPerStepMs: value((s) => s.cpuPerStepMs),
    ownerTaskMs: value((s, m, r) => r.find((p) => p.owner).pageTaskMs),
    coordinatorTaskMs: runs.every((t) => t.rows.some((r) => r.visible && r.work >= 0))
      ? value((s, m, rows) => median(rows.filter((r) => r.visible && r.work >= 0).map((r) => r.pageTaskMs)))
      : undefined,
    frameP95: value((s) => s.frameP95.median),
    timerP95: value((s) => s.timerP95),
    zombiesStart: value((s) => s.zombieStart),
    zombiesEnd: value((s) => s.zombieEnd),
    kills: value((s) => s.kills),
  };
});
console.table(summary);
if (out) {
  const report = {
    kind: "local-webrtc-model-comparison",
    protocol,
    settings,
    rounds: +rounds,
    platform: [process.platform, process.arch, cpus()[0].model, cpus().length],
    chromium: [...versions][0],
    units,
    summary,
    trials,
  };
  await writeFile(out, JSON.stringify(report, null, 2) + "\n");
}
