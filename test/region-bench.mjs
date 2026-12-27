// Run production area simulation, views, replication and recovery over
// deterministic, delayed queues. One process models *every* browser. A
// tick is virtual game time. Wall time is intentionally separate.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { HZ, ACTIVE_LIMIT, defenseSlots, equipment, waveBudget } from "../src/game.ts";
import { GAME_VERSION } from "../src/version.ts";
import { targetRegions } from "../src/regions/layout.ts";
import { OWNER_LIMIT } from "../src/regions/policy.ts";
import { MAX_PLAYERS } from "../src/session.ts";
import { Lab } from "./region-lab.mjs";

const { values } = parseArgs({
  options: {
    players: { type: "string", default: "100" },
    ticks: { type: "string", default: "180" },
    layout: { type: "string", default: "split" },
    seed: { type: "string", default: "435" },
    wave: { type: "string", default: "1" },
    areas: { type: "string" },
    "delay-ticks": { type: "string", default: "1" },
    "jitter-ticks": { type: "string", default: "0" },
    "check-every": { type: "string", default: "60" },
    profile: { type: "boolean" },
    out: { type: "string" },
    compare: { type: "string" },
    gate: { type: "boolean" },
  },
});
const integer = (key, min, max) => {
  const n = Number(values[key]);
  assert.ok(Number.isInteger(n) && n >= min && n <= max, "Invalid --" + key);
  return n;
};
const players = integer("players", 8, MAX_PLAYERS);
const config = {
  players,
  ticks: integer("ticks", 30, 18000),
  layout: values.layout,
  seed: integer("seed", 0, 0xffffffff),
  wave: integer("wave", 1, 100),
  areas: values.areas
    ? integer("areas", 1, Math.min(players - 1, 100))
    : players <= OWNER_LIMIT
      ? 1
      : targetRegions(players),
  delayTicks: integer("delay-ticks", 1, 10),
  jitterTicks: integer("jitter-ticks", 0, 5),
  checkEvery: integer("check-every", 15, 18000),
};
assert.ok(["split", "crowd", "bridge"].includes(config.layout));
const baseline = values.compare ? JSON.parse(await readFile(values.compare, "utf8")) : undefined;
if (baseline) assert.deepEqual(baseline.config, config, "Compare the same workload and delay model");
const start = performance.now();
const l = new Lab(players, config.layout, {
  profile: values.profile,
  seed: config.seed,
  wave: config.wave,
  rtt: config.delayTicks * 2,
  jitter: config.jitterTicks,
  regions: config.areas,
});
const owners = l.owners,
  users = [...l.clients.values()].filter((c) => c.worker < 0);
const checks = [];
// Sample actual actor positions. This measures the game graph from view
// service to active authority, excluding the fixed viewer link, forwarded
// packets that are still travelling and actors in the middle of a handoff.
const paths = { sameWorker: 0, direct: 0, viaOneWorker: 0, inTransit: 0 };
function samplePaths() {
  let active = 0;
  for (const { sector, d, worker } of owners)
    for (const { id } of sector.w.players) {
      const seat = d.seats.get(id);
      if (seat === worker) paths.sameWorker++;
      else if (d.linked(seat, worker)) paths.direct++;
      else paths.viaOneWorker++;
      active++;
    }
  paths.inTransit += players - active;
}
function verify(world, missing = 0) {
  assert.equal(world.players.length, players - missing);
  assert.equal(world.peak, players);
  let budget = 0;
  for (let n = config.wave; n <= world.wave; n++) budget += waveBudget(n, players);
  assert.equal(
    world.kills + world.zombies.length + world.spawning,
    budget,
    "Missing or duplicate spawn ticket",
  );
  assert.ok(world.zombies.length <= ACTIVE_LIMIT);
  for (const kind of defenseSlots) {
    const { stock, capacity } = equipment[kind];
    assert.ok(
      world.players.every((p) => Number.isInteger(p[stock]) && p[stock] >= 0 && p[stock] <= capacity),
    );
  }
  assert.ok(world.crates.length <= 16);
  assert.equal(new Set(world.zombies.map((z) => z.id)).size, world.zombies.length);
  assert.equal(new Set(world.players.map((p) => p.id)).size, world.players.length);
}
const delays = [],
  last = new Map(),
  horde = [];
const profiles = new Map(Array.from(l.clients.keys(), (id) => [id, []]));
// Limit memory on long runs. Uniformly sample up to 600 virtual steps.
const stride = Math.ceil(config.ticks / 600);
for (let i = 1; i <= config.ticks; i++) {
  l.play();
  horde.push(l.audit().living);
  samplePaths();
  if (l.elapsed && i % stride === 0) for (const [id, times] of profiles) times.push(l.elapsed[id]);
  for (const [id, view] of l.views) {
    if (view.ack === undefined || last.get(id) === view.ack) continue;
    last.set(id, view.ack);
    delays.push((i - view.ack) & 65535);
  }
  if (i % config.checkEvery === 0 || i === config.ticks) {
    const who = owners[(checks.length + 1) % owners.length].id;
    const recovered = l.recover(new Set([who]));
    verify(recovered, 1);
    assert.ok(!recovered.players.some((p) => p.id === who));
    checks.push({ tick: i, ownerRemoved: who, kills: recovered.kills, zombies: recovered.zombies.length });
  }
}
const result = l.recover();
verify(result);
const room = l.clients.get(1);
if (config.areas === 1) {
  assert.equal(owners[0], room);
  assert.ok(room.sector && room.stats.steps > 0 && !room.copies.size);
} else
  assert.ok(!room.sector && !room.copies.size && room.stats.steps === 0 && room.stats.remoteActions === 0);
assert.equal(l.frames.size, players, "Missing player view");
assert.equal(last.size, players, "Missing input confirmation");
// In small groups some browsers keep backups without leading an area.
// Check the assigned copies, including those held by a backup-only peer.
l.verifyBackups();
const raw = l.report();
const { steps, ...stats } = raw;
function range(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const at = (f) => sorted[Math.max(0, Math.ceil(f * sorted.length) - 1)];
  return { min: at(0), median: at(0.5), p95: at(0.95), max: at(1) };
}
const kbps = (n) => Math.round((n * HZ) / l.now / 10) / 100;
const report = {
  format: 1,
  mode: "in-memory",
  protocol: GAME_VERSION,
  config,
  ...(values.profile
    ? {
        timings: {
          units:
            "elapsed JS ms per peer per sampled step, includes scheduling and garbage collection on shared test process",
          stride,
          samplesPerPeer: profiles.get(1).length,
          ownerP95: range(owners.map((o) => +range(profiles.get(o.id)).p95.toFixed(3))),
          viewerP95: range(users.map((o) => +range(profiles.get(o.id)).p95.toFixed(3))),
          roomP95: +range(profiles.get(1)).p95.toFixed(3),
        },
      }
    : {}),
  units: { rates: "decimal KB per virtual second before transport framing", delay: "game ticks", hz: HZ },
  stats: {
    ...stats,
    steps: range(steps),
    roomSteps: room.stats.steps,
    ackDelay: range(delays),
    paths,
    ownerUpload: range(owners.map((c) => kbps(c.stats.sentBytes))),
    roomUpload: kbps(room.stats.sentBytes),
    roomDownload: kbps(room.stats.receivedBytes),
    viewerUpdates: range(users.map((c) => Math.round(((c.stats.frames * HZ) / l.now) * 10) / 10)),
    viewerDownload: range(users.map((c) => kbps(c.stats.receivedBytes))),
    visiblePlayers: range(users.map((c) => l.views.get(c.id).w.players.length)),
    ownedPlayers: range(owners.map((c) => c.sector.w.players.length)),
    ownedZombies: range(owners.map((c) => c.sector.w.zombies.length)),
    liveRange: range(horde),
    activeZombies: result.zombies.length,
    kills: result.kills,
    remaining: result.spawning,
  },
  recoveryChecks: checks,
  runner: {
    elapsedMs: Math.round(performance.now() - start),
    peakRSSMiB: Math.round(process.resourceUsage().maxRSS / 1024),
  },
};
console.log(JSON.stringify(report, null, 2));
if (values.out) await writeFile(values.out, JSON.stringify(report, null, 2) + "\n");
if (values.gate) {
  assert.equal(stats.stalls, 0, "One or more areas ran out of backup capacity");
  assert.equal(report.stats.steps.min, config.ticks);
  assert.ok(stats.shots > 0);
}
if (baseline) {
  assert.equal(baseline.format, report.format);
  assert.equal(baseline.mode, report.mode);
  const comparison = {};
  for (const metric of [
    "workerUp",
    "workerDown",
    "clientUp",
    "clientDown",
    "sent",
    "shots",
    "cross",
    "kills",
  ]) {
    const before = baseline.stats[metric],
      now = report.stats[metric];
    const change = before ? Math.round((now / before - 1) * 1000) / 10 : null;
    comparison[metric] = { before, now, percent: change };
  }
  console.table(comparison);
  if (values.gate) {
    for (const k of ["workerUp", "workerDown", "clientDown", "sent"])
      assert.ok(report.stats[k] <= baseline.stats[k] * 1.1, k + " up more than 10%");
    assert.ok(stats.shots >= baseline.stats.shots * 0.9, "Less work than the reference run");
    assert.ok(report.stats.ackDelay.p95 <= baseline.stats.ackDelay.p95 + 1, "Slower input confirmation");
  }
}
