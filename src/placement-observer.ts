import { Fights } from "./fights.ts";
import { AreaRouting } from "./area-routing.ts";
import { AreaDirectory, roomSalt, type Grant } from "./areas.ts";
import { HZ, type Game, type World } from "./game.ts";
import { Planner, unavailable, type Load, type Peer, type Recommendation } from "./placement.ts";
import type { Room } from "./room.ts";
import { ArenaShards } from "./shards.ts";

const interval = 2500;
const lifetime = 3 * interval;
const limit = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n)));

// This message has no player ID. The receiving end uses the actual channel
// and, for forwarded reports, the coordinator's own branch assignment.
export function encodeLoad(m: Load, lead = false) {
  return JSON.stringify({
    type: "load",
    ...(lead && { lead: 1 }),
    v: [
      m.tick,
      limit(m.stepMs * 100, 100000),
      m.delayMs ?? -1,
      m.rttMs ?? -1,
      m.bytesPerSecond,
      m.queuedBytes,
      +m.hidden,
    ],
  });
}

const maxima = [0xffffffff, 100000, 10000, 10000, 1_000_000_000, 10_000_000, 1];
export function decodeLoad(value: unknown): Load | undefined {
  if (!Array.isArray(value) || value.length !== maxima.length) return;
  for (let i = 0; i < maxima.length; i++) {
    const min = i === 2 || i === 3 ? -1 : 0;
    if (!Number.isSafeInteger(value[i]) || value[i] < min || value[i] > maxima[i]) return;
  }
  const [tick, step, delay, rtt, bytesPerSecond, queuedBytes, hidden] = value;
  return {
    tick,
    stepMs: step / 100,
    delayMs: delay < 0 ? null : delay,
    rttMs: rtt < 0 ? null : rtt,
    bytesPerSecond,
    queuedBytes,
    hidden: !!hidden,
  };
}

function p95(samples: number[]) {
  samples.sort((a, b) => a - b);
  return samples[Math.ceil(samples.length * 0.95) - 1];
}

// Input delay includes the game clock, forwarding, queues and return trip.
// It is distinct from the browser's round-trip time to its immediate neighbor.
export class Meter {
  private sent = new Map<number, number>();
  private steps: number[] = [];
  private delays: number[] = [];
  private start: number;
  private bytes: number;
  constructor(now: number, bytes: number) {
    this.start = now;
    this.bytes = bytes;
  }
  input(sample: number, now: number) {
    this.sent.delete((sample - 128) & 65535);
    this.sent.set(sample, now);
  }
  step(now: number, ms: number, ack?: number) {
    if (this.steps.length < 128) this.steps.push(ms);
    if (ack === undefined) return;
    const sent = this.sent.get(ack);
    if (sent !== undefined) {
      this.sent.delete(ack);
      if (this.delays.length < 128) this.delays.push(now - sent);
    }
  }
  collect(now: number, tick: number, bytes: number, queued: number, hidden: boolean, rtt?: number): Load {
    const sample = {
      tick,
      stepMs: limit(p95(this.steps) * 100, 100000) / 100,
      delayMs: this.delays.length ? limit(p95(this.delays), 10000) : null,
      rttMs: rtt === undefined ? null : limit(rtt, 10000),
      bytesPerSecond: limit(((bytes - this.bytes) * 1000) / Math.max(1, now - this.start), 1_000_000_000),
      queuedBytes: limit(queued, 10_000_000),
      hidden,
    };
    this.bytes = bytes;
    this.start = now;
    this.steps.length = this.delays.length = 0;
    return sample;
  }
}

export type Snapshot = {
  sharding?: boolean;
  tick: number;
  leader: number;
  eligible: number;
  peers: Peer[];
  fights: Recommendation[];
  areas: Grant[];
  version: number;
  costMs: number;
};

function summary(r: Snapshot) {
  return {
    tick: r.tick,
    players: r.peers.length,
    eligible: r.eligible,
    costMs: r.costMs,
    version: r.version,
    owners: r.areas.map((a) => a.owner),
    ...(r.areas.some((a) => a.east) && { east: r.areas.map((a) => a.east ?? a.owner) }),
    fights: r.fights.map((g) => ({
      id: g.id,
      size: g.members.length,
      from: g.from,
      shared: g.shared,
      suggested: g.suggested?.id ?? null,
      backups: g.backups,
      reason: g.reason,
      pending: g.pending,
      liveScore: g.live.score.total,
      suggestedScore: g.suggested?.score.total ?? null,
    })),
  };
}

// The hub plans placement. In live rooms the active map also schedules
// zombie decisions. In observation rooms it only collects receipts.
export class PlacementObserver {
  readonly routes = new AreaRouting();
  readonly shards = new ArenaShards();
  private reports = new Map<number, { at: number; load: Load; good: number; weight: 1 | 2 }>();
  private world?: World;
  private meter?: Meter;
  private next = 0;
  private fights = new Fights();
  private planner = new Planner();
  private directory = new AreaDirectory();
  private history: ReturnType<typeof summary>[] = [];
  latest?: Snapshot;
  received = 0;
  sentBytes = 0;

  reset() {
    this.routes.clear();
    this.shards.reset();
    this.world = this.meter = this.latest = undefined;
    this.reports.clear();
    this.history.length = 0;
    this.received = this.sentBytes = 0;
    this.fights = new Fights();
    this.planner = new Planner();
    this.directory = new AreaDirectory();
  }
  forget(id: number) {
    this.reports.delete(id);
    this.shards.forget(id);
  }
  input(sample: number) {
    this.meter?.input(sample, performance.now());
  }
  receive(id: number, value: unknown, now: number) {
    if (!this.world || now - (this.reports.get(id)?.at ?? -Infinity) < 1000) return;
    const load = decodeLoad(value);
    if (!load || load.tick > this.world.tick || this.world.tick - load.tick > HZ * 2) return;
    if (load.tick <= (this.reports.get(id)?.load.tick ?? -1)) return;
    this.record(id, load, now, false);
    this.received++;
  }
  private record(id: number, load: Load, at: number, self: boolean) {
    const previous = this.reports.get(id);
    const recent = previous && at - previous.at < lifetime ? previous.good : 0;
    const good = unavailable({ id, load, path: self ? "self" : "direct", parent: null }) ? 0 : recent + 1;
    const margin = recent && previous?.weight === 2;
    const strong =
      load.stepMs <= (margin ? 10 : 8) &&
      (load.delayMs ?? 0) <= (margin ? 210 : 150) &&
      load.queuedBytes <= (margin ? 16384 : 8192);
    this.reports.set(id, { at, load, good, weight: strong ? 2 : 1 });
  }
  step(room: Room, game: Game, now: number, ms: number, ack?: number) {
    const w = game.w;
    if (this.world && this.world !== w) this.reset();
    if (w.players.length < 2 && !this.world) return;
    if (!this.meter || now - this.next > interval) {
      this.world = w;
      this.meter = new Meter(now, room.gameBytesSent);
      // Spread the first report of every wave of arrivals across one second.
      this.next = now + (room.host ? 1000 : 500 + ((room.id * 617) % 1000));
    }
    if (room.sharding && (room.host || !globalThis.document?.hidden)) {
      const before = performance.now();
      this.shards.schedule(
        { host: room.host, id: room.id, term: room.term, send: (bytes) => room.sendShard(bytes) },
        game,
        this.routes.current(w.tick),
      );
      ms += performance.now() - before;
    }
    this.meter.step(now, ms, ack);
    if (room.host) this.fights.observe(w.tick, game.events);
    if (now < this.next) return;
    this.next = now + (room.host ? 1000 : interval);
    let queued = 0;
    for (const link of room.peers.values()) queued = Math.max(queued, link.channel?.bufferedAmount ?? 0);
    const upstream = room.host ? undefined : room.peers.get(1);
    const rtt =
      upstream?.measuredAt !== undefined && now - upstream.measuredAt < 10000 ? upstream.ms : undefined;
    const load = this.meter.collect(
      now,
      w.tick,
      room.gameBytesSent,
      queued,
      globalThis.document?.hidden ?? false,
      rtt,
    );
    if (!room.host) {
      if (room.transport?.owner === room.id || (room.sharding && upstream?.channel?.protocol === "branch"))
        return;
      const report = encodeLoad(load, !!room.cb?.action && !room.transport);
      if (room.postObservation(1, report)) this.sentBytes += report.length;
      return;
    }
    // Finish delivering this game's ordered step first. A closed room, a
    // restart or a real handoff invalidates this deferred read of the world.
    setTimeout(() => {
      if (this.world !== w || room.closed || !room.host) return;
      this.evaluate(room, w, load, performance.now());
    }, 0);
  }
  private evaluate(room: Room, world: World, local: Load, now: number) {
    const leader = room.id;
    this.record(leader, local, now, true);
    const peers = world.players.map(({ id }): Peer => {
      const r = this.reports.get(id);
      const warming = (r?.good ?? 0) < 2;
      const weight = r?.weight;
      if (id === leader) return { id, parent: null, path: "self", load: local, warming, weight };
      const parent = room.branches.parent.get(id) ?? leader;
      const link = room.peers.get(parent === leader ? id : parent);
      const path = link?.online && !link.closing ? room.pathFor(id) : "offline";
      let load = r && now - r.at < lifetime && world.tick - r.load.tick < HZ * 6 ? r.load : undefined;
      if (
        room.sharding &&
        load &&
        parent === leader &&
        link?.measuredAt !== undefined &&
        link.ms !== undefined &&
        now - link.measuredAt < 10000
      )
        load = { ...load, rttMs: link.ms };
      return { id, parent, path, load, warming, weight };
    });
    const groups = this.fights.groups(world.tick, world.players);
    const candidates = room.sharding
      ? this.shards.candidates(leader, peers, world.tick, world.zombies.length, room.transport?.owner)
      : peers;
    const fights = this.planner.plan(leader, groups, candidates);
    const areas = this.directory.plan(roomSalt(room.code), world.tick, candidates, fights);
    if (room.sharding) this.shards.split(world, areas, roomSalt(room.code));
    this.routes.publish(room, world.tick, areas);
    const eligible = room.sharding
      ? peers.filter((p) => this.shards.available(p.id)).length
      : peers.filter((p) => !unavailable(p)).length;
    const costMs = Math.round((performance.now() - now) * 100) / 100;
    const version = this.routes.table?.version ?? 0;
    this.latest = {
      tick: world.tick,
      leader,
      eligible,
      peers,
      fights,
      areas,
      version,
      costMs,
      sharding: room.sharding,
    };
    this.history.push(summary(this.latest));
    if (this.history.length > 120) this.history.shift();
    if (room.sharding && !room.transport && !room.regions?.enabled)
      room.authority?.choose(this.shards.report().coordinators);
  }
  // The planner may have proposed a new map for the next window. Show the
  // active assignment, including any areas the hub has taken back early.
  get liveAreas() {
    const s = this.latest;
    if (!s?.sharding || !this.world) return;
    const map = this.routes.current(this.world.tick);
    const current = (id: number | undefined) => (id && this.shards.available(id) ? id : s.leader);
    return {
      tick: this.world.tick,
      version: map?.version ?? 0,
      owners: s.areas.map(({ area }) => current(map?.owners[area - 1])),
      ...(map?.cells && { cells: map.cells.map(current) }),
      ...(map?.east && { east: map.east.map(current) }),
    };
  }
  report() {
    // All values are room-scoped player numbers, aggregate costs and map tiles.
    return {
      mode: this.latest?.sharding ? "sharded" : "observe",
      ...(this.latest?.sharding && { shards: this.shards.report(), liveAreas: this.liveAreas }),
      received: this.received,
      latest: this.latest,
      history: this.history,
      routing: this.routes.totals,
      borders: this.routes.borders.stats,
      heard: this.routes.neighbors,
    };
  }
}
