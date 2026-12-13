import { AREA_COUNT, areaOf } from "./area-address.ts";
import type { Grant } from "./areas.ts";
import { HZ, type Frame, type World } from "./game.ts";
import type { Room } from "./room.ts";
import type { Sample } from "./wire.ts";

// A routing table can change independently of the addresses clients use.
// The current room term fences an old real coordinator, and version fences
// replaced area maps within that term. None of these messages grants writes.
export type AreaMap = {
  type: "areas";
  term: number;
  version: number;
  start: number;
  owners: number[];
};
type Batch = { count: number; digest: number };
type Window = Batch & { version: number; start: number; tick: number };
type Note = { id: number; tick: number; count: number };
export type Pulse = Window & { type: "gossip"; term: number; id: number; echo?: Note };

const duration = 2 * HZ;
const refresh = 5 * HZ;
const lifetime = 2 * refresh;
const uint = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
const same = (a: number[], b: number[]) => a.every((owner, i) => owner === b[i]);
const blank = (): Batch => ({ count: 0, digest: 0x811c9dc5 });
const hash = (a: number, b: number) => Math.imul(a ^ b, 16777619) >>> 0;

export function validMap(msg: AreaMap, term: number) {
  return (
    msg?.type === "areas" &&
    msg.term === term &&
    uint(msg.version) &&
    msg.version > 0 &&
    uint(msg.start) &&
    Array.isArray(msg.owners) &&
    msg.owners.length === AREA_COUNT &&
    msg.owners.every(uint)
  );
}

function validNote(msg: Note) {
  return !!msg && uint(msg.id) && msg.id > 0 && uint(msg.tick) && uint(msg.count);
}

// Idle candidates already send load reports. Only exchange receipts for
// actual inputs. An empty area's heartbeat would repeat the same information.
const encodePulse = (p: Pulse) => {
  const values = [p.term, p.version, p.id, p.start, p.tick, p.count, p.digest];
  if (p.echo) values.push(p.echo.id, p.echo.tick, p.echo.count);
  return JSON.stringify({ type: "gossip", v: values });
};
export function decodePulse(v: unknown): Pulse | undefined {
  if (!Array.isArray(v) || (v.length !== 7 && v.length !== 10) || !v.every(uint)) return;
  const [term, version, id, start, tick, count, digest] = v;
  const echo = v.length === 10 ? { id: v[7], tick: v[8], count: v[9] } : undefined;
  return { type: "gossip", term, version, id, start, tick, count, digest, echo };
}

// A read-only subscription to the *existing* ordered input stream. Every
// browser already receives that stream for lockstep. Only proposed owners
// process the addressed subset. The live coordinator checks their receipts.
export class AreaRouting {
  private serial = 0;
  private active?: AreaMap;
  private pending?: AreaMap;
  private owners: number[] = [];
  private batches = new Map<number, Batch>();
  private expected = new Map<number, Window>();
  private heard = new Map<number, Note>();
  private start = 0;
  private lastTick = 0;
  readonly totals = {
    maps: 0,
    addressed: 0,
    legacy: 0,
    corrected: 0,
    assigned: 0,
    unassigned: 0,
    verified: 0,
    verifiedInputs: 0,
    verifiedRemoteInputs: 0,
    missed: 0,
    mismatches: 0,
    received: 0,
    learned: 0,
  };

  get table() {
    return this.pending ?? this.active;
  }
  get neighbors() {
    return [...this.heard.values()].filter((n) => this.lastTick - n.tick < lifetime);
  }
  // Keep the high-water mark over restarts in the same room.
  clear() {
    this.active = this.pending = undefined;
    this.owners = [];
    this.batches.clear();
    this.expected.clear();
    this.heard.clear();
    this.start = this.lastTick = 0;
    for (const key of Object.keys(this.totals) as (keyof typeof this.totals)[]) this.totals[key] = 0;
  }

  publish(room: Room, tick: number, grants: Grant[]) {
    const owners = grants.map((g) => g.owner ?? 0);
    const prev = this.table;
    const change = !prev || !same(prev.owners, owners);
    if (!room.host || (!change && tick + 1 - prev.start < refresh)) return;
    this.serial = Math.max(this.serial, prev?.version ?? 0) + Number(change);
    // Switch on a window boundary so no in-flight batch is split between maps.
    const start = Math.ceil(tick / duration) * duration + 1;
    const next: AreaMap = { type: "areas", term: room.term, version: this.serial, start, owners };
    this.stage(next, room.term);
  }

  // One bit per subscription. The room coordinator is the only browser
  // that needs the complete directory. Non-owners get no map updates.
  private subscribe(room: Room, next: AreaMap) {
    const masks = new Map<number, number>();
    for (const id of this.owners) masks.set(id, 0); // Explicitly revoke departed owners.
    next.owners.forEach((id, i) => {
      if (id) masks.set(id, (masks.get(id) ?? 0) | (1 << i));
    });
    this.totals.maps++;
    for (const [id, mask] of masks) {
      if (id === room.id) continue;
      const v = [next.term, next.version, next.start, mask];
      room.postObservation(id, JSON.stringify({ type: "areas", v }));
    }
  }

  subscription(id: number, term: number, v: unknown) {
    if (!Array.isArray(v) || v.length !== 4 || !v.every(uint) || v[0] !== term || v[3] >= 2 ** AREA_COUNT)
      return false;
    const [, version, start, mask] = v;
    const owners = Array.from({ length: AREA_COUNT }, (_, i) => (mask & (1 << i) ? id : 0));
    return this.stage({ type: "areas", term, version, start, owners }, term);
  }

  stage(msg: AreaMap, term: number) {
    if (!validMap(msg, term)) return false;
    const prev = this.table;
    if (prev && (msg.version < prev.version || msg.start < prev.start)) return false;
    if (prev && msg.version === prev.version && !same(prev.owners, msg.owners)) return false;
    this.pending = msg;
    return true;
  }

  // Use the source position before the step. Prediction, lag, and even a
  // forged address cannot move a command to a different area. Movement
  // across a border begins using the destination on the following tick.
  frame(room: Room, w: World, inputs: Frame) {
    const tick = w.tick + 1;
    if (this.pending && this.pending.start <= tick) {
      // Only send the last proposal for this boundary, before its first step.
      if (room.host) this.subscribe(room, this.pending);
      if (this.active?.version !== this.pending.version) {
        this.owners = [...new Set(this.pending.owners.filter(Boolean))].sort((a, b) => a - b);
        this.batches.clear();
        this.heard.clear();
      }
      this.active = this.pending;
      this.pending = undefined;
    }
    const map = this.active;
    if (!map || tick - map.start >= lifetime || (!room.host && !this.owners.includes(room.id))) return;
    if (!this.batches.size || this.lastTick + 1 !== tick) {
      this.start = tick;
      this.batches.clear();
      if (room.host) {
        for (const id of this.owners) this.batches.set(id, blank());
      } else this.batches.set(room.id, blank());
    }
    this.lastTick = tick;
    for (const p of w.players) {
      const c: Sample | undefined = inputs[p.id];
      if (!c) continue;
      const area = areaOf(p);
      const owner = map.owners[area - 1];
      if (room.host) {
        if (p.id !== room.id) {
          if (!c.area) this.totals.legacy++;
          else {
            this.totals.addressed++;
            if (c.area !== area) this.totals.corrected++;
          }
        }
        if (owner) this.totals.assigned++;
        else this.totals.unassigned++;
      }
      const b = this.batches.get(owner);
      if (!b) continue;
      // Hash the address, sender, step, movement, action, slot and fire.
      // Facing-only aim is compressed differently on different replicas.
      const flags =
        (c.dx + 1) |
        ((c.dy + 1) << 2) |
        (c.fire << 4) |
        (c.action << 6) |
        (+c.vertical << 8) |
        ((c.slot ?? 15) << 9) |
        (area << 13);
      b.digest = hash(hash(hash(b.digest, tick), p.id), flags);
      b.count++;
    }
    if (tick % duration) return;
    const window = { version: map.version, start: this.start, tick };
    if (room.host) {
      this.totals.missed += this.expected.size;
      this.expected.clear();
      for (const [id, b] of this.batches) if (b.count) this.expected.set(id, { ...window, ...b });
    }
    const mine = this.batches.get(room.id);
    this.batches.clear();
    if (!mine?.count) return;
    const echo = this.neighbors.filter((n) => tick - n.tick <= lifetime).sort((a, b) => b.tick - a.tick)[0];
    const note: Pulse = { type: "gossip", term: room.term, id: room.id, ...window, ...mine, echo };
    if (room.host) this.receive(room, room.id, note);
    else room.postObservation(1, encodePulse(note));
  }

  // Each owner sends one bounded summary to a rotating peer, carrying one
  // recent observation from another owner. The current WebRTC tree transports
  // it. This is advisory information only, never a vote or an ownership update.
  receive(room: Room, from: number, msg: Pulse) {
    if (
      msg?.type !== "gossip" ||
      msg.term !== room.term ||
      !validNote(msg) ||
      !uint(msg.digest) ||
      !uint(msg.version) ||
      !uint(msg.start)
    )
      return;
    if (room.host) {
      const want = this.expected.get(from);
      if (!want || msg.id !== from || want.tick !== msg.tick || want.version !== msg.version) return;
      this.expected.delete(from);
      if (want.start !== msg.start || want.count !== msg.count || want.digest !== msg.digest) {
        this.totals.mismatches++;
        return;
      }
      this.totals.verified++;
      this.totals.verifiedInputs += msg.count;
      if (from !== room.id) this.totals.verifiedRemoteInputs += msg.count;
    } else if (from !== 1 || !this.owners.includes(room.id)) return;
    if (
      this.active?.version !== msg.version ||
      msg.tick > this.lastTick + duration ||
      this.lastTick - msg.tick > lifetime
    )
      return;
    const clean = ({ id, tick, count }: Note): Note => ({ id, tick, count });
    const echo =
      msg.echo &&
      validNote(msg.echo) &&
      (!room.host || this.owners.includes(msg.echo.id)) &&
      msg.echo.tick < msg.tick &&
      msg.tick - msg.echo.tick <= lifetime
        ? clean(msg.echo)
        : undefined;
    if (room.host) {
      const index = this.owners.indexOf(msg.id);
      if (index < 0 || this.owners.length < 2) return;
      const offset = 1 + (Math.floor(msg.tick / duration) % (this.owners.length - 1));
      const to = this.owners[(index + offset) % this.owners.length];
      if (to !== room.id) {
        room.postObservation(to, encodePulse({ ...msg, echo }));
        return;
      }
    }
    if ((this.heard.get(msg.id)?.tick ?? -1) >= msg.tick) return;
    if (this.heard.size >= AREA_COUNT && !this.heard.has(msg.id)) return;
    this.heard.set(msg.id, clean(msg));
    this.totals.received++;
    if (
      echo &&
      this.heard.size < AREA_COUNT &&
      echo.id !== room.id &&
      echo.id !== msg.id &&
      (this.heard.get(echo.id)?.tick ?? -1) < echo.tick
    ) {
      this.heard.set(echo.id, echo);
      this.totals.learned++;
    }
  }
}
