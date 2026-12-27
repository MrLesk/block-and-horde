import type { Rescue } from "./spectate.ts";
import { charge, readKnock } from "../charge.ts";
import { type Effect, type Player, COLS, ROWS, W, H } from "../game.ts";
import { MAX_PLAYERS } from "../session.ts";
import { Reader, Writer, writeRow, readRows, type Rows } from "./codec.ts";
import {
  STOCK_START,
  CAMERA_FIELDS,
  EXTRA_STOCK,
  PLAYER_FIELDS,
  player,
  valid,
  initial,
  readEvent,
  writeEvent,
  readPicture,
  kind,
  identity,
  PLAYER,
  ZOMBIE,
  CRATE,
  ROCKET,
  TOSS,
} from "./scene.ts";
import { walk, stride, pose, readActor, writeActor, allowedSlots, validVitals } from "./appearance.ts";
import { SPECTATE_TICKS } from "./spectate.ts";
import { MAX_REGIONS } from "./layout.ts";
import { readMap, writeMap, type MapTiles } from "./minimap.ts";

// A viewer only needs the appearance of other players. The full inventory,
// input receipt and movement generation travel once, to their owner. The
// previous roster provides an implicit order for the next update. A normal
// step fits in one byte. An actor entering or leaving the view is explicit.
const STILL = 224,
  POSE = 225,
  STATUS = 226,
  LEAVE = 227;
// The remaining byte codes cover runs of 2..29 unchanged actors.
const MAX_RUN = 256 - LEAVE;
function unchanged(a: number[], b: number[]) {
  return (
    a === b ||
    (a[0] === b[0] &&
      a[1] === b[1] &&
      pose(a) === pose(b) &&
      a[5] === b[5] &&
      a[6] === b[6] &&
      a[8] === b[8] &&
      a[9] === b[9] &&
      a[15] === b[15])
  );
}
function writeChange(out: Writer, a: number[], b: number[]) {
  // A transfer can change a timer even on a straight walk. Prefix
  // the normal stride with only the fields that actually changed.
  const flags =
    Number(a[5] !== b[5]) |
    (Number(a[6] !== b[6]) << 1) |
    (Number(a[8] !== b[8] || a[9] !== b[9]) << 2) |
    (Number(a[15] !== b[15]) << 3);
  if (flags) {
    out.byte(STATUS).byte(flags);
    if (flags & 1) out.uint(b[5]);
    if (flags & 2) out.int(b[6] - a[6]);
    if (flags & 4) out.byte(b[8] * 16 + b[9]);
    if (flags & 8) out.byte(b[15]);
    if (a[0] === b[0] && a[1] === b[1] && pose(a) === pose(b)) {
      out.byte(STILL);
      return;
    }
  }

  const code = stride(a, b);
  if (code >= 0) {
    out.byte(code);
    return;
  }
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  // An irregular turn, stop or correction always carries exact offsets.
  out.byte(POSE).byte(pose(b)).int(dx).int(dy);
}
function advance(r: Reader, a: number[], n: number) {
  if (n === STATUS) {
    const flags = r.byte();
    if (!flags || flags > 15) throw Error("Invalid actor fields");
    if (flags & 1) a[5] = r.uint();
    if (flags & 2) a[6] += r.int();
    if (flags & 4) {
      const slots = r.byte();
      a[8] = slots >> 4;
      a[9] = slots & 15;
    }
    if (flags & 8) a[15] = r.byte();
    if (!validVitals(a[5]) || !Number.isSafeInteger(a[6]) || !allowedSlots(a[8], a[9])) throw Error("Invalid actor");
    n = r.byte();
    if (n === STILL) return;
    if (n > POSE) throw Error("Invalid status movement");
  }
  if (n === POSE) {
    const f = r.byte();
    if ((f & 31) > 23 || f >= 64) throw Error("Invalid movement");
    a[2] = f & 31;
    a[4] = f & 32 ? -1 : 1;
    a[0] += r.int();
    a[1] += r.int();
  } else {
    walk(a, n);
  }
  if (a[0] < 0 || a[0] >= W || a[1] < 0 || a[1] >= H) throw Error("Outside the map");
}

// Active protection and rapid-fire bonuses use absolute deadlines. A
// negative value is a paused duration, which needs no translation.
export function onCameraClock(row: number[], offset: number) {
  if (!offset || (row[6] <= 0 && row[17] <= 0)) return row;
  const copy = row.slice();
  if (copy[6] > 0) copy[6] += offset;
  if (copy[17] > 0) copy[17] += offset;
  return copy;
}

// Keep only the objects in the last picture and the one being assembled.
// A tile can be visible from two regions during a handoff, so collect the
// last row before writing any changes. Rows belong to immutable page images.
type Visible = { id: number; seen: number; row: number[]; before?: number[]; source: number[] };
class VisibleRows {
  readonly entries = new Map<number, Visible>();
  readonly list: Visible[] = [];
  frame = 0;
  previous = 0;
  count = 0;
  private readonly actors: boolean;
  constructor(actors = false) {
    this.actors = actors;
  }
  start() {
    // A view can be incomplete while its owner is crossing. Forget
    // uncommitted additions without changing the last sent picture.
    while (this.list.length > this.previous) this.entries.delete(this.list.pop()!.id);
    this.frame++;
    this.count = 0;
    return this;
  }
  get(id: number) {
    const found = this.entries.get(id);
    return found?.seen === this.frame ? found.row : undefined;
  }
  prepare(rows: Rows | VisibleRows) {
    // Collected rows keep the previous picture for the next delta.
    // Two cameras cannot share that state.
    if (rows === this) return;
    if (!(rows instanceof Map)) throw Error("Rows belong to another camera");
    this.start();
    for (const [id, row] of rows) this.set(id, row);
  }
  finish(n: number) {
    this.list.length = this.previous = n;
  }
  set(id: number, source: number[], shift = 0) {
    const prior = this.entries.get(id);
    if (prior?.seen !== this.frame) this.count++;
    if (prior) {
      prior.seen = this.frame;
      // The publisher sends immutable rows. Keep the time at which we
      // first displayed an event, even if its area has gone quiet.
      if (prior.source === source) return;
    }
    let row = source;
    if (this.actors) {
      // A new walk pose carries the same protection deadline. Keep
      // its first display time even as two peers' packets drift apart.
      if (source[6] > 0 && prior && prior.source[6] === source[6] && prior.source[18] === source[18])
        shift = prior.row[6] - source[6];
      if (shift && source[6] > 0) row = onCameraClock(source, shift);
    } else if (shift) {
      const type = kind(id);
      row = source.slice();
      if (type === ZOMBIE) {
        row[2] += shift;
        row[3] += shift;
        if (row[5]) row[5] += shift;
      } else {
        row[type === CRATE ? 0 : 5] += shift;
        if (type === ROCKET) row[6] += shift;
      }
    }
    if (prior) {
      prior.row = row;
      prior.source = source;
    } else {
      const cell = { id, seen: this.frame, row, source, before: undefined };
      this.entries.set(id, cell);
      this.list.push(cell);
    }
  }
  write(out: Writer, replace: boolean, keepCharge?: (row: number[]) => boolean) {
    let keep = 0;
    for (const c of this.list) {
      if (c.seen !== this.frame) {
        // Retain a charging giant only on the camera. Never reinsert a
        // missing actor into the combat pages or predict its next move.
        if (c.before && c.before[7] > 1 && kind(c.id) === ZOMBIE && keepCharge?.(c.before)) {
          if (replace) writeRow(out, c.id, c.before, undefined, initial);
          this.list[keep++] = c;
          continue;
        }
        if (!replace && c.before) out.uint(c.id).byte(0);
        this.entries.delete(c.id);
        continue;
      }
      if (replace || c.row !== c.before) {
        writeRow(out, c.id, c.row, replace ? undefined : c.before, initial);
        c.before = c.row;
      }
      this.list[keep++] = c;
    }
    this.finish(keep);
  }
}

export type CameraSample = {
  tick: number;
  minimap?: MapTiles;
  bird?: boolean;
  wave: number;
  rest: number;
  me: number[];
  watching?: number;
  rescue?: Rescue;
  spectateIn?: number;
  canCycle?: boolean;
  people: Rows | VisibleRows;
  objects: Rows | VisibleRows;
  events: Effect[];
  atBorder?: (id: number, row: number[]) => boolean;
  keepCharge?: (row: number[]) => boolean;
};

export class VisualSender {
  private crossing = new Map<number, number>();
  private people = new VisibleRows(true);
  private objects = new VisibleRows();
  collect() {
    return { people: this.people.start(), objects: this.objects.start() };
  }
  private tick = 0;
  private minimap?: MapTiles;
  private bird = false;
  private rescue?: Rescue;
  encode(tag: number, c: CameraSample) {
    const t = Math.max(this.tick, c.tick);
    // Reserve the low bits for a rescue marker, a local throw, non-default
    // supplies and an updated minimap. Ordinary frames need no extra bytes.
    // After landing only the simulation needs to remember who hit us.
    const impact = c.me[PLAYER_FIELDS];
    const airborne = impact && readKnock(impact).age < charge.throwSteps.length;
    const stockChanged = EXTRA_STOCK.some((initial, i) => c.me[STOCK_START + i] !== initial);
    const changed =
      c.rescue?.id !== this.rescue?.id || c.rescue?.x !== this.rescue?.x || c.rescue?.y !== this.rescue?.y;
    const bird = !!c.bird;
    const map = c.minimap !== this.minimap || bird !== this.bird ? c.minimap : undefined;
    const out = new Writer(256)
      .byte(tag)
      .uint(t)
      .uint(c.wave)
      .uint(32 * c.rest + (map ? (bird ? 24 : 8) : 0) + (stockChanged ? 4 : 0) + (airborne ? 2 : 0) + Number(changed));
    if (map) {
      writeMap(out, map, this.bird === bird ? this.minimap : undefined, bird);
      this.minimap = map;
      this.bird = bird;
    }
    if (changed) {
      this.rescue = c.rescue;
      out.uint(c.rescue?.id ?? 0);
      if (c.rescue) out.uint(c.rescue.x).uint(c.rescue.y);
    }
    for (let i = 0; i < STOCK_START; i++) out.int(c.me[i]);
    if (stockChanged) for (let i = STOCK_START; i < CAMERA_FIELDS; i++) out.uint(c.me[i]);
    if (airborne) out.uint(impact);
    // Live players pay no extra bytes. The local row stays the viewer's
    // own, including during a revive far away from the spectated player.
    if (!c.me[5]) {
      out.uint((c.watching ?? 0) * 2 + Number(!!c.canCycle));
      if (!c.watching) out.uint(c.spectateIn ?? 0);
    }
    const people = this.people;
    people.prepare(c.people);
    this.objects.prepare(c.objects);
    let run = 0,
      keep = 0;
    const flush = () => {
      if (run) out.byte(run === 1 ? STILL : LEAVE + run - 1);
      run = 0;
    };
    const list = people.list;
    for (let i = 0; i < people.previous; i++) {
      const cell = list[i],
        id = cell.id,
        a = cell.before!;
      const b = cell.seen === people.frame ? cell.row : undefined;
      // The old area has already removed the player, but the new one
      // may still be saving the arrival. Keep only the screen pose.
      // No ghost enters the pages used by collision or combat.
      if (!b && c.atBorder?.(id, a)) {
        const since = this.crossing.get(id) ?? t;
        if (t - since < 8) {
          this.crossing.set(id, since);
          list[keep++] = cell;
          if (++run === MAX_RUN) flush();
          continue;
        }
      }
      if (this.crossing.size) this.crossing.delete(id);
      if (b && unchanged(a, b)) {
        list[keep++] = cell;
        if (++run === MAX_RUN) flush();
        continue;
      }
      flush();
      if (!b) {
        out.byte(LEAVE);
        people.entries.delete(id);
        continue;
      }
      writeChange(out, a, b);
      cell.before = b;
      list[keep++] = cell;
    }
    flush();
    out.uint(list.length - people.previous);
    for (let i = people.previous; i < list.length; i++) {
      const cell = list[i];
      out.uint(cell.id);
      writeActor(out, cell.row);
      cell.before = cell.row;
      list[keep++] = cell;
    }
    people.finish(keep);
    this.tick = t;
    // A nearly cleared camera is cheaper to describe from scratch.
    // The low bit resets objects only. Player movement stays continuous.
    const replace = this.objects.previous >= 24 && this.objects.count * 5 <= this.objects.previous;
    out.uint(c.events.length * 2 + Number(replace));
    for (const e of c.events) writeEvent(out, e);
    // All non-player changes share a single patch. No per-area header or
    // remove/recreate pair each time a zombie crosses a page boundary.
    this.objects.write(out, replace, c.keepCharge);
    return out.done();
  }
}

function validVisual(k: number, a: number[]) {
  // Temporary local projectile IDs are disambiguated by region.
  const type = kind(k);
  if (type === PLAYER) throw Error("Unexpected player in object list");
  if (type === TOSS || type === ROCKET) k = Math.floor(identity(k) / MAX_REGIONS) * 8 + type;
  valid(k, a);
}

export class VisualReceiver {
  minimap?: MapTiles;
  private people: Rows = new Map();
  private objects: Rows = new Map();
  private pages = new Map([[0, this.objects]]);
  private id: number;
  tick = 0;
  wave = 0;
  rest = 0;
  ack?: number;
  me?: Player;
  watching = 0;
  rescue?: Rescue;
  spectateIn = 0;
  canCycle = false;
  events: Effect[] = [];
  constructor(id: number) {
    this.id = id;
  }
  apply(r: Reader) {
    const t = r.uint(0xffffffff);
    if (t < this.tick) throw Error("View went backwards");
    this.wave = r.uint();
    const rest = r.uint();
    this.rest = Math.floor(rest / 32);
    if (rest & 8) this.minimap = readMap(r, this.minimap, undefined, !!(rest & 16));
    if (rest % 2) {
      const id = r.uint(0xffffffff);
      if (id === this.id) throw Error("Invalid rescue target");
      this.rescue = id ? { id, x: r.uint(W - 1), y: r.uint(H - 1) } : undefined;
    }
    const row = Array.from({ length: STOCK_START }, () => r.int());
    for (const initial of EXTRA_STOCK) row.push(rest & 4 ? r.uint() : initial);
    row.push(0);
    if (rest & 2) row.push(r.uint());
    valid(this.id * 8, row);
    this.me = player(this.id, row, t);
    const target = this.me.health ? 0 : r.uint(0x1ffffffff);
    this.watching = Math.floor(target / 2);
    this.canCycle = !!(target & 1);
    this.spectateIn = !this.me.health && !this.watching ? r.uint(SPECTATE_TICKS) : 0;
    if (this.watching === this.id) throw Error("Invalid spectator target");
    if (row[3] >= 0) this.ack = row[3];
    let skip = 0;
    for (const [id, a] of this.people) {
      if (skip) {
        skip--;
        continue;
      }
      const n = r.byte();
      if (n > LEAVE) {
        skip = n - LEAVE;
        continue;
      }
      if (n === STILL) continue;
      if (n === LEAVE) this.people.delete(id);
      else advance(r, a, n);
    }
    if (skip) throw Error("Invalid actor run");
    const add = r.uint(MAX_PLAYERS - this.people.size - 1);
    for (let i = 0; i < add; i++) {
      const id = r.uint(0xffffffff);
      if (!id || id === this.id || this.people.has(id)) throw Error("Duplicate actor");
      this.people.set(id, readActor(r, PLAYER_FIELDS));
    }
    const header = r.uint(2049);
    if (header & 1) this.objects.clear();
    const n = header >> 1;
    for (let i = 0; i < n; i++) {
      const e = readEvent(r);
      if (this.events.length < 1024) this.events.push(e);
    }
    // No camera row is shared with another client. Snapshots materialize
    // fresh game objects, so the next delta can update these rows in place.
    readRows(r.raw(r.remaining), this.objects, validVisual, true, initial);
    if (this.objects.size > MAX_PLAYERS * 6 + 2 * COLS * ROWS) throw Error("Excessive object count");
    this.tick = t;
  }
  snapshot() {
    const scene = readPicture(this.pages, this.tick);
    scene.players.push(this.me!);
    for (const [id, a] of this.people) scene.players.push(player(id, a, this.tick));
    // The local player stays first. Keep other actors in their stable
    // wire order. Only the renderer needs a depth order, once per draw.
    return scene;
  }
}
