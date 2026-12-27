import { AREA_COUNT, cellAddress, LEAVES, tileArea } from "./area-address.ts";
import { ownerAt, type AreaMap } from "./area-routing.ts";
import { mix, type Grant } from "./areas.ts";
import {
  ACTIVE_LIMIT,
  COLS,
  HZ,
  grid,
  living,
  type Game,
  type HordeTurn,
  type World,
  type Zombie,
} from "./game.ts";
import { unavailable, type Peer } from "./placement.ts";
import { packMoves, unpackMoves } from "./wire.ts";

// The shortest interval between moves is eight ticks. Each four-tick
// window covers exactly one possible turn per zombie, four to seven ticks
// after the common input snapshot. The hub never waits for a response.
export const SHARD_RESULT = 0xb5;
const PERIOD = 4;
const HEADER = 17;
const hash = (a: number, b: number) => Math.imul(a ^ b, 16777619) >>> 0;
const address = (z: Zombie) => z.x + z.y * COLS;
type Task = { id: number; cell: number; due: number };
type Job = { base: number; term: number; version: number; digest: number; tasks: Task[] };
type Decision = { cell: number; owner: number; term: number; version: number; action: number };
type Health = { score: number; failures: number; until: number };
type Schedule = {
  term: number;
  host: boolean;
  id: number;
  send: (bytes: Uint8Array<ArrayBuffer>) => boolean;
};

// Only confirmed world data is used. A peer that missed an admission,
// movement or death gets a different job fingerprint and cannot shift
// subsequent decisions onto the wrong zombie.
function job(base: number, map: AreaMap): Job {
  return { base, term: map.term, version: map.version, digest: 0x811c9dc5, tasks: [] };
}
function include(batch: Job, z: Zombie) {
  const cell = address(z);
  batch.digest = hash(hash(hash(batch.digest, z.id), cell), z.delay);
  batch.tasks.push({ id: z.id, cell, due: batch.base + z.delay });
}
function reply(batch: Job, moves: Uint8Array) {
  const bytes = new Uint8Array(HEADER + Math.ceil(moves.length / 2));
  const view = new DataView(bytes.buffer);
  bytes[0] = SHARD_RESULT;
  view.setUint32(1, batch.term, true);
  view.setUint32(5, batch.version, true);
  view.setUint32(9, batch.base, true);
  view.setUint32(13, batch.digest, true);
  packMoves(bytes, HEADER, moves);
  return bytes;
}

export class ArenaShards {
  private health = new Map<number, Health>();
  private selected = new Set<number>();
  private eligible = new Set<number>();
  private hot = new Map<number, { count: number; until: number }>();
  private jobs = new Map<number, Job>();
  private decisions = new Map<number, Map<number, Decision>>();
  private byOwner = new Map<number, number>();
  private lastTick = 0;
  readonly stats = {
    assigned: 0,
    received: 0,
    expired: 0,
    rejected: 0,
    planned: 0,
    applied: 0,
    local: 0,
    sentBytes: 0,
    planMs: 0,
    splits: 0,
    merges: 0,
    partitions: AREA_COUNT,
  };
  report() {
    return { ...this.stats, coordinators: [...this.selected], byOwner: [...this.byOwner] };
  }
  get eligiblePeers() {
    return [...this.eligible];
  }
  available(id: number) {
    return this.eligible.has(id);
  }
  reset() {
    this.health.clear();
    this.selected.clear();
    this.eligible.clear();
    this.hot.clear();
    this.jobs.clear();
    this.decisions.clear();
    this.byOwner.clear();
    this.lastTick = 0;
    for (const k of Object.keys(this.stats) as (keyof typeof this.stats)[]) this.stats[k] = 0;
    this.stats.partitions = AREA_COUNT;
  }
  forget(id: number) {
    this.selected.delete(id);
    this.eligible.delete(id);
    this.health.delete(id);
    this.jobs.delete(id);
    for (const moves of this.decisions.values())
      for (const [z, d] of moves) if (d.owner === id) moves.delete(z);
  }
  // Restrict spokes to existing physical neighbors of the current hub.
  // Reports must pass the same two-sample capacity gate as placement.
  // Smooth noisy measurements and give incumbents a small margin.
  candidates(leader: number, peers: Peer[], tick: number, zombies: number, exclude?: number) {
    const pool: { id: number; cost: number }[] = [];
    for (const p of peers) {
      if (p.id === exclude || p.parent !== leader || unavailable(p)) continue;
      const m = p.load!;
      if (m.rttMs === null || m.rttMs > 90) continue;
      const cost = m.rttMs + 4 * m.stepMs + m.queuedBytes / 1024 + (m.delayMs ?? 0) * 0.1;
      const h = this.health.get(p.id) ?? { score: cost, failures: 0, until: 0 };
      h.score = h.score * 0.7 + cost * 0.3;
      this.health.set(p.id, h);
      if (tick >= h.until) pool.push({ id: p.id, cost: h.score - (this.selected.has(p.id) ? 6 : 0) });
    }
    pool.sort((a, b) => a.cost - b.cost || a.id - b.id);
    // Keep the star bounded even in a room with hundreds of capable clients.
    const count = Math.min(
      100,
      Math.max(
        2,
        Math.ceil(peers.length / 8),
        Math.ceil(zombies / 240),
        Math.min(
          this.selected.size,
          Math.max(Math.ceil((zombies + 60) / 240), Math.ceil((peers.length + 2) / 8)),
        ),
      ),
    );
    // A faster candidate may win the next placement. The previous owner
    // keeps its current assignment until the map actually changes.
    this.eligible = new Set(pool.map((p) => p.id));
    this.selected = new Set(pool.slice(0, count).map((p) => p.id));
    return peers.map((p) =>
      (this.selected.size ? this.selected.has(p.id) : p.id === leader) ? p : { ...p, warming: true },
    );
  }
  // A busy parent range can split repeatedly. Its first child keeps the
  // incumbent, and the others choose distinct candidates by rendezvous hash.
  split(world: World, grants: Grant[], salt = 0) {
    const counts = new Uint16Array(AREA_COUNT * 2),
      players = new Uint16Array(AREA_COUNT);
    for (const z of world.zombies) counts[cellAddress(z.x, z.y) >> 3]++;
    for (const p of world.players) players[tileArea(grid(p.x), grid(p.y)) - 1]++;
    const capacity = Math.min(LEAVES, 2 ** Math.floor(Math.log2(Math.max(1, this.selected.size))));
    let partitions = AREA_COUNT;
    for (const g of grants) {
      const i = g.area - 1,
        local = players[i],
        west = counts[i * 2],
        east = counts[i * 2 + 1];
      const populated = local > 0 || west + east >= 12;
      const crowd = west + east >= 48 && Math.min(west, east) >= 10;
      const scale = world.players.length;
      const desired = Math.max(
        crowd ? 2 : 1,
        populated ? (scale >= 128 ? 16 : scale >= 64 ? 8 : scale >= 24 ? 4 : scale >= 8 ? 2 : 1) : 1,
        local >= 25 ? 16 : local >= 13 ? 8 : local >= 7 ? 4 : local >= 4 ? 2 : 1,
      );
      const old = this.hot.get(g.area);
      const available = g.owner && this.selected.has(g.owner) ? capacity : 1;
      const hold = old && world.tick < old.until && old.count > desired;
      const count = Math.min(available, hold ? old.count : desired);
      if (count > (old?.count ?? 1)) this.stats.splits++;
      if (count < (old?.count ?? 1)) this.stats.merges++;
      if (count === 1 || !g.owner) {
        this.hot.delete(g.area);
        continue;
      }
      this.hot.set(g.area, { count, until: hold ? old.until : world.tick + HZ * 4 });
      partitions += count - 1;
      const assigned = [g.owner];
      for (let j = 1; j < count; j++) {
        const key = mix(salt ^ (i * LEAVES + j * (LEAVES / count)));
        const backup = j === 1 ? g.backups.find((id) => this.selected.has(id) && id !== g.owner) : undefined;
        let winner = 0,
          best = -1;
        if (!backup)
          for (const id of this.selected) {
            if (assigned.includes(id)) continue;
            const score = mix(key ^ id);
            if (score > best) {
              winner = id;
              best = score;
            }
          }
        assigned.push(backup ?? winner);
      }
      g.east = assigned[count / 2];
      if (count > 2)
        g.cells = Array.from({ length: LEAVES }, (_, j) => assigned[Math.floor((j * count) / LEAVES)]);
    }
    this.stats.partitions = partitions;
  }

  // Every participant already has the confirmed snapshot. Only the hub
  // indexes all jobs. A spoke runs path selection for its own cells.
  schedule(peer: Schedule, game: Game, map: AreaMap | undefined) {
    const w = game.w,
      base = w.tick;
    if (w.intermission || w.over) {
      // No turns run between waves. Retire the dead horde's work now so
      // it cannot accumulate or count against a healthy owner later.
      if (this.jobs.size) this.jobs.clear();
      if (this.decisions.size) this.decisions.clear();
      return;
    }
    if (base % PERIOD || !map || map.term !== peer.term || !w.zombies.length) return;
    if (
      !peer.host &&
      !map.owners.includes(peer.id) &&
      !map.east?.includes(peer.id) &&
      !map.cells?.includes(peer.id)
    )
      return;
    if (peer.host && !this.eligible.size) return;
    const start = performance.now();
    const mine = job(base, map);
    const moves: number[] = [];
    for (const z of w.zombies) {
      if (z.delay < PERIOD || z.delay >= 2 * PERIOD || game.snareFor(z)) continue;
      const owner = ownerAt(map, cellAddress(z.x, z.y));
      if (!owner) continue;
      if (peer.host) {
        if (!this.eligible.has(owner)) continue;
        let batch = this.jobs.get(owner);
        if (!batch || batch.base !== base) this.jobs.set(owner, (batch = job(base, map)));
        include(batch, z);
        this.stats.assigned++;
      } else if (owner === peer.id) {
        if (!moves.length) game.paths(living(w));
        include(mine, z);
        // Only propose the player route. The live turn compares distances
        // again before diverting a zombie to a turret.
        moves.push(game.zombieAction(z, base + z.delay, null));
      }
    }
    if (moves.length) {
      const data = reply(mine, Uint8Array.from(moves));
      if (peer.send(data)) this.stats.sentBytes += data.length;
      this.stats.planned += moves.length;
    }
    this.stats.planMs += performance.now() - start;
  }
  // Identity comes from a direct WebRTC connection. The sender supplies
  // neither player IDs nor zombie IDs, positions, health, damage or times.
  receive(from: number, data: Uint8Array, term: number, map: AreaMap | undefined) {
    const batch = this.jobs.get(from);
    const reject = () => {
      this.stats.rejected++;
      return false;
    };
    if (
      !batch ||
      !map ||
      !this.eligible.has(from) ||
      data[0] !== SHARD_RESULT ||
      data.length !== HEADER + Math.ceil(batch.tasks.length / 2)
    )
      return reject();
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (
      batch.term !== term ||
      map.term !== term ||
      batch.version !== map.version ||
      v.getUint32(1, true) !== term ||
      v.getUint32(5, true) !== batch.version ||
      v.getUint32(9, true) !== batch.base ||
      v.getUint32(13, true) !== batch.digest ||
      this.lastTick >= batch.base + PERIOD
    )
      return reject();
    const moves = unpackMoves(data, HEADER, batch.tasks.length);
    if (!moves) return reject();
    this.jobs.delete(from);
    const h = this.health.get(from);
    if (h) h.failures = 0;
    for (let i = 0; i < moves.length; i++) {
      const task = batch.tasks[i];
      let row = this.decisions.get(task.due);
      if (!row) this.decisions.set(task.due, (row = new Map()));
      row.set(task.id, { owner: from, term, version: batch.version, cell: task.cell, action: moves[i] });
    }
    this.stats.received += moves.length;
    return true;
  }
  // Discard missing jobs before the first due turn. Never hold the game
  // clock for a slow or suspended browser.
  turn(tick: number, map: AreaMap | undefined, term: number) {
    this.lastTick = tick;
    for (const [id, batch] of this.jobs) {
      if (batch.term !== term || map?.term !== term || batch.version !== map.version) {
        this.jobs.delete(id);
        continue;
      }
      if (tick < batch.base + PERIOD) continue;
      this.jobs.delete(id);
      this.stats.expired += batch.tasks.length;
      const h = this.health.get(id);
      if (h && ++h.failures >= 3) {
        h.until = tick + 5 * HZ;
        h.failures = 0;
        this.selected.delete(id);
        this.eligible.delete(id);
      }
    }
    const row = this.decisions.get(tick);
    this.decisions.delete(tick);
    if (!map || map.term !== term || !this.eligible.size || !row?.size) return;
    let owner = 0,
      used = 0,
      count = 0;
    const moves = new Uint8Array(ACTIVE_LIMIT);
    const orders: HordeTurn = {
      pick: (z) => {
        const d = row.get(z.id);
        if (
          !d ||
          d.term !== term ||
          d.version !== map.version ||
          d.cell !== address(z) ||
          !this.eligible.has(d.owner)
        )
          return;
        owner = d.owner;
        return d.action;
      },
      record: (action, accepted) => {
        moves[count++] = action;
        if (!accepted) this.stats.local++;
        else {
          used++;
          this.stats.applied++;
          this.byOwner.set(owner, (this.byOwner.get(owner) ?? 0) + 1);
        }
      },
    };
    return { orders, finish: () => (used ? moves.subarray(0, count) : undefined) };
  }
}
