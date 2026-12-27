import { charge, aimX, aimY, readCharge, strideTicks, strideToward } from "../charge.ts";
import { COLOSSUS, variants } from "../infected.ts";
import { propAt } from "../props.ts";
import { publicActor } from "./appearance.ts";
import { nearestRescue, type Rescue } from "./spectate.ts";
import { COLS, ROWS, W, H, S, HZ, grid, TURRET, equipment, type Player, type Effect, type World } from "../game.ts";
import { type Directory, intersects, distance, type Rect, MAX_REGIONS } from "./layout.ts";
import {
  apply,
  initial,
  kind,
  identity,
  key,
  player,
  zombie,
  pageRect,
  pointPage,
  PAGES,
  PLAYER,
  PLAYER_FIELDS,
  ZOMBIE,
  CRATE,
  WALL,
  TOSS,
  ROCKET,
  type Pages,
  type Stage,
  type Picture,
  type Patch,
} from "./scene.ts";
import { type Score, tileCenter } from "./state.ts";
import { emptyFringe, PLAYER_FRINGE, type Fringe } from "./sector.ts";
import { VisualReceiver, VisualSender, onCameraClock, type CameraSample } from "./visual.ts";
import { Living, DOWN, SPECTATE_TICKS, chooseTarget, type Tracking } from "./spectate.ts";
import { Writer, diff, type Rows, type Reader } from "./codec.ts";
import { MapFeed, type MapTiles } from "./minimap.ts";

import { cameraOrigin, validCanvas } from "../camera.ts";

export type Mask = Uint8Array;
export const empty = () => new Uint8Array(PAGES / 8);
export const has = (m: Mask, i: number) => !!(m[i >> 3] & (1 << (i & 7)));
export const include = (m: Mask, i: number) => (m[i >> 3] |= 1 << (i & 7));
export const same = (a: Mask, b: Mask) => a.every((v, i) => v === b[i]);
export const pages = Array.from({ length: PAGES }, (_, p) => pageRect(p));
export const maskFor = (r: Rect, pad = 0) => {
  const mask = empty();
  for (let i = 0; i < PAGES; i++) if (intersects(r, pages[i], pad)) include(mask, i);
  return mask;
};

// Match the camera clamp. Use a little extra space for motion prediction
// and actors already in flight. Updates are sent only at page changes.
function viewBox(px: number, py: number, width: number, height: number, wider: boolean) {
  const x = cameraOrigin(px, width, W),
    y = cameraOrigin(py - 6, height, H);
  // 15 ordinary samples can move 45 pixels. A slow but responsive
  // route can use up to 24 samples, or 72 pixels.
  const pad = wider ? 6 : 4;
  return {
    left: grid(x) - pad,
    top: grid(y) - pad,
    right: grid(x + width) + pad + 1,
    bottom: grid(y + height) + pad + 1,
  };
}
export function camera(p: Pick<Player, "x" | "y">, width = 550, height = 360, wider = false) {
  return maskFor(viewBox(p.x, p.y, width, height, wider));
}

export type Stream = Stage & { area: number; wave: number; rest: number };
type PageCache = {
  tick: number;
  wave: number;
  rest: number;
  pages: Pages;
  ready: Mask;
};
const cache = (): PageCache => ({ tick: 0, wave: 0, rest: 0, pages: new Map(), ready: empty() });
const watchEvent = (mask: Mask, e: Effect) => e.type !== "wave" && has(mask, pointPage(e));
function store(c: PageCache, s: Stream, filter?: Mask) {
  const patches = s.patches.filter((p) => {
    if (filter && !has(filter, p.page)) return false;
    if (p.full) include(c.ready, p.page);
    return has(c.ready, p.page);
  });
  apply(c.pages, patches, true);
  c.tick = s.tick;
  c.wave = s.wave;
  c.rest = s.rest;
  return patches;
}
function forget(c: PageCache, mask: Mask) {
  for (const id of c.pages.keys()) if (!has(mask, id)) c.pages.delete(id);
  for (let i = 0; i < c.ready.length; i++) c.ready[i] &= mask[i];
}
const update = (area: number, c: PageCache, patches: Patch[], events: Effect[] = []): Stream => ({
  area,
  tick: c.tick,
  wave: c.wave,
  rest: c.rest,
  patches,
  events,
});
// The journal retains the authoritative rows. Neighbor cameras need
// appearance and movement, not everyone's input number, ammunition,
// cooldowns or personal score. Project both ends of a delta identically
// so a late subscriber starts with the same baseline as a live viewer.
function visibleRows(rows: Rows | undefined, seats: Map<number, number>, target: number) {
  if (!rows) return;
  let out: Rows | undefined;
  for (const [k, a] of rows) {
    if (kind(k) !== PLAYER || seats.get(identity(k)) === target) continue;
    out ??= new Map(rows);
    out.set(k, publicActor(PLAYER_FIELDS, a));
  }
  return out ?? rows;
}

// One shared page per update, plus a personalized copy only for a
// browser that actually serves a player in that page. Other subscribers
// can share the same first hop. Standby copies always use the full rows.
export class Publisher {
  private watchers = new Map<number, Mask>();
  private current = cache();
  private area: number;
  private seats: Map<number, number>;
  private batches?: { mask: Mask; targets: number[] }[];
  private post: (targets: number[], s: Stream) => void;
  constructor(d: Directory, area: number, post: (targets: number[], s: Stream) => void) {
    this.seats = d.seats;
    this.area = area;
    this.post = post;
    this.current.ready = maskFor(d.layout.regions[area]);
  }
  private patch(page: number, rows: Rows | undefined, target: number, full = false): Patch {
    const out = new Writer();
    const before = full ? undefined : this.current.pages.get(page);
    diff(out, visibleRows(rows, this.seats, target), visibleRows(before, this.seats, target), initial);
    return { page, full, data: out.done() };
  }
  subscribe(target: number, mask: Mask) {
    const rows: Patch[] = [],
      last = this.watchers.get(target);
    for (let p = 0; p < PAGES; p++)
      if (has(mask, p) && (!last || !has(last, p)) && has(this.current.ready, p))
        rows.push(this.patch(p, this.current.pages.get(p), target, true));
    if (mask.some(Boolean)) this.watchers.set(target, mask);
    else this.watchers.delete(target);
    this.batches = undefined;
    if (rows.length) this.post([target], update(this.area, this.current, rows));
  }
  commit(stage: Stage, pages: Pages, wave: number, rest: number) {
    const personal = new Map<number, Map<number, Patch>>();
    const shared = stage.patches.map((p) => {
      // Committed projectiles can be visible outside the launch page.
      include(this.current.ready, p.page);
      const rows = pages.get(p.page);
      if (!rows) return p;
      const viewers = new Set<number>();
      for (const k of rows.keys()) if (kind(k) === PLAYER) viewers.add(this.seats.get(identity(k)) ?? -1);
      if (!viewers.size) return p;
      for (const id of viewers) {
        const mask = this.watchers.get(id);
        if (!mask || !has(mask, p.page)) continue;
        let edits = personal.get(id);
        if (!edits) personal.set(id, (edits = new Map()));
        edits.set(p.page, viewers.size === 1 ? p : this.patch(p.page, rows, id, p.full));
      }
      return this.patch(p.page, rows, -1, p.full);
    });
    this.current.pages = pages;
    this.current.tick = stage.tick;
    this.current.wave = wave;
    this.current.rest = rest;
    if (!this.batches) {
      const groups = new Map<string, { mask: Mask; targets: number[] }>();
      for (const [target, mask] of this.watchers) {
        const key = mask.join(",");
        const group = groups.get(key);
        if (group) group.targets.push(target);
        else groups.set(key, { mask, targets: [target] });
      }
      this.batches = [...groups.values()];
    }
    for (const { mask, targets } of this.batches) {
      const patches = shared.filter((p) => has(mask, p.page));
      const events = stage.events.filter((e) => watchEvent(mask, e));
      const group: number[] = [];
      for (const id of targets) {
        const edits = personal.get(id);
        if (!edits) {
          group.push(id);
          continue;
        }
        const mine = patches.map((p) => edits.get(p.page) ?? p).filter((p) => p.full || p.data.length);
        if (mine.length || events.length) this.post([id], update(this.area, this.current, mine, events));
      }
      if (!group.length) continue;
      const common = patches.filter((p) => p.full || p.data.length);
      if (common.length || events.length) this.post(group, update(this.area, this.current, common, events));
    }
  }
}

type Spectator = {
  mask: Mask;
  events: Effect[];
  ready: boolean;
  area: number;
  generation: number;
  muted?: boolean;
  pending?: boolean;
  shown?: { tick: number; actor: number; generation: number; offset: number };
  bodyPage?: number;
  me?: number[];
  watching?: number;
  watchAt?: number;
  cycle?: -1 | 1;
  waitingSince?: number;
  x?: number;
  y?: number;
  width: number;
  height: number;
  wider: boolean;
  bird?: boolean;
  wire: VisualSender;
};
export type Subscriptions = Tracking & {
  rescue?: (changes: Map<number, Rescue | undefined>) => void;
  busyViewer?: (id: number) => boolean;
  request: (area: number, mask: Mask) => void;
  deliver: (id: number, encode: (tag: number) => Uint8Array<ArrayBuffer>) => void;
};

type Focus = { area: number; row: number[] };

function sample(
  id: number,
  lens: Spectator,
  sectors: PageCache[],
  d: Directory,
  focus?: Focus,
): CameraSample | undefined {
  const home = sectors[lens.area];
  const me = lens.me;
  if (!me || !home || lens.x === undefined || lens.y === undefined) return;
  // Workers share whole pages. For each viewer trim only the extra
  // tiles at page edges. Keep the full fringe for the authority.
  const rect = viewBox(lens.x, lens.y, lens.width, lens.height, lens.wider);
  const outside = (x: number, y: number) =>
    x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom;
  // A new area may be some steps behind the previous one. Anchor its
  // first complete frame to the last displayed tick, then let its own
  // clock advance the camera. Never pin the view until it catches up.
  const prior = lens.shown;
  const clock = focus ? sectors[focus.area] : home;
  const actor = focus ? lens.watching! : id;
  const generation = focus ? focus.row[18] : lens.generation;
  const offset =
    prior?.actor === actor && prior.generation === generation
      ? prior.offset
      : Math.max(0, (prior?.tick ?? 0) - clock.tick);
  const tick = clock.tick + offset;
  const { objects, people } = lens.wire.collect();
  for (let i = 0; i < sectors.length; i++) {
    const c = sectors[i];
    if (!c.pages.size) continue;
    const shift = tick - c.tick;
    for (const [p, rows] of c.pages)
      if (has(lens.mask, p))
        for (const [k, a] of rows) {
          const type = kind(k),
            actor = identity(k);
          if (type === PLAYER) {
            if (actor !== id && !outside(grid(a[0]), grid(a[1])) && (people.get(actor)?.[18] ?? -1) < a[18])
              people.set(actor, a, shift);
          } else if (type === TOSS || type === ROCKET) {
            objects.set((actor * MAX_REGIONS + i) * 8 + type, a, shift);
          } else if (shift && (type === CRATE || (type === WALL && a[5]))) {
            objects.set(k, a, shift);
          } else if (type === ZOMBIE) {
            if (outside(a[0] % COLS, Math.floor(a[0] / COLS))) continue;
            // Movement timestamps are only used during the visible part of a
            // stride. Do not send a new deadline every time two clocks differ
            // by a tick. Correct a larger skew at the edge of a slow area.
            objects.set(k, a, a[7] || (Math.abs(shift) > 4 && c.tick - a[2] < 24) ? shift : 0);
          } else objects.set(k, a);
        }
  }
  lens.shown = { tick, actor, generation, offset };
  // A batched update can skip the last stride before a transfer.
  // Include the landing tile. The new owner can take longer to publish
  // a stationary giant than a moving one. Only the camera retains it.
  const keepCharge = (a: number[]) => {
    const at = a[0],
      lane = readCharge(a[7]);
    if (home.rest || outside(at % COLS, Math.floor(at / COLS)) || !("target" in lane)) return false;
    const stride = strideToward(at, lane.target);
    let due = a[3];
    for (let step = 1; step <= charge.strides; step++) {
      const i = at + step * stride;
      if (d.tiles[i] !== d.tiles[at]) {
        if (tick - due >= (i === lane.target ? variants[COLOSSUS].stepTicks : 8)) return false;
        return !lens.events.some(
          (e) =>
            (e.type === "crash" || (e.type === "kill" && e.kind === COLOSSUS)) &&
            Math.abs(e.x - aimX(i)) <= 4 * S &&
            Math.abs(e.y - aimY(i)) <= 4 * S,
        );
      }
      if (i === lane.target) break;
      due += strideTicks(stride);
    }
    return false;
  };
  // A transfer can leave a short gap between a removal and the new
  // owner's first update. Limit visual continuity to rostered players
  // whose last confirmed tile is near a border and still inside the view.
  const atBorder = (actor: number, a: number[]) => {
    const x = grid(a[0]),
      y = grid(a[1]);
    if (outside(x, y) || !d.seats.has(actor)) return false;
    const r = d.layout.regions[d.at(x, y)];
    return (
      (r.left > 0 && x - r.left < 2) ||
      (r.right < COLS && r.right - x <= 2) ||
      (r.top > 0 && y - r.top < 2) ||
      (r.bottom < ROWS && r.bottom - y <= 2)
    );
  };
  return {
    tick,
    wave: home.wave,
    rest: home.rest,
    me: onCameraClock(me, tick - home.tick),
    watching: lens.watching,
    people,
    objects,
    events: lens.events,
    atBorder,
    keepCharge,
  };
}

// One access peer for each player, even near a four-way border. It keeps
// only the union of subscribed pages, and forwards a different subset to
// each player. A cache entry is not authority over the entities it shows.
export class Access {
  readonly minimap = new MapFeed();
  private mapChanged = false;
  ready = false;
  private readonly sectors: PageCache[];
  private readonly directory: Directory;
  private readonly coverage: Mask[];
  private readonly wanted: Mask[];
  private readonly clients = new Map<number, Spectator>();
  private readonly fringe: Mask;
  private readonly own: number;
  private readonly bounds?: Rect;
  private readonly cb: Subscriptions;
  readonly living: Living;
  private fallen = new Map<number, Rescue>();
  constructor(d: Directory, own: number, cb: Subscriptions) {
    this.directory = d;
    this.own = own;
    this.cb = cb;
    this.living = new Living(d, own, cb);
    this.bounds = d.layout.regions[own];
    this.fringe = this.bounds ? maskFor(this.bounds, PLAYER_FRINGE) : empty();
    this.sectors = d.layout.regions.map(() => cache());
    this.coverage = d.layout.regions.map((r) => maskFor(r));
    this.wanted = d.layout.regions.map(() => empty());
  }
  private refresh() {
    const union = empty();
    for (const { mask: m, bodyPage, me } of this.clients.values()) {
      for (let i = 0; i < m.length; i++) union[i] |= m[i];
      // Keep exactly one extra page for a downed player's revival and input receipts.
      if (bodyPage !== undefined && me?.[5] === 0) include(union, bodyPage);
    }
    for (let area = 0; area < this.coverage.length; area++) {
      const mask = empty();
      for (let i = 0; i < mask.length; i++)
        mask[i] = this.coverage[area][i] & (union[i] | (area === this.own ? 0 : this.fringe[i]));
      if (same(mask, this.wanted[area])) continue;
      this.wanted[area] = mask;
      forget(this.sectors[area], mask);
      this.cb.request(area, mask);
    }
  }
  private lens(id: number) {
    let lens = this.clients.get(id);
    if (!lens) {
      lens = {
        mask: empty(),
        area: -1,
        generation: -1,
        wire: new VisualSender(),
        muted: this.directory.layout.away?.includes(id),
        events: [],
        ready: false,
        width: 550,
        height: 360,
        wider: false,
      };
      this.clients.set(id, lens);
    }
    return lens;
  }
  private center(lens: Spectator, x: number, y: number) {
    lens.x = x;
    lens.y = y;
    const mask = camera({ x, y }, lens.width, lens.height, lens.wider);
    if (same(mask, lens.mask)) return false;
    lens.mask = mask;
    this.ready = lens.ready = true;
    return true;
  }
  // The client describes the size of its screen. Only a committed owner
  // can set the center, including immediately after a handoff or a respawn.
  locate(id: number, area: number, generation: number, x: number, y: number) {
    const lens = this.lens(id);
    lens.area = area;
    lens.generation = generation;
    lens.bodyPage = pointPage({ x, y });
    lens.me = undefined;
    this.ready = lens.ready = true;
    if (this.center(lens, x, y)) this.refresh();
  }
  resize(id: number, width: number, height: number, wider = false, bird = false) {
    if (!validCanvas(width, height)) return false;
    const lens = this.lens(id);
    if (lens.width === width && lens.height === height && lens.wider === wider && !!lens.bird === bird) return true;
    lens.bird = bird;
    lens.wider = wider;
    this.ready = lens.ready = true;
    lens.width = width;
    lens.height = height;
    if (lens.x !== undefined && lens.y !== undefined && this.center(lens, lens.x, lens.y)) this.refresh();
    return true;
  }
  leave(id: number) {
    this.fallen.delete(id);
    if (this.living.leave(id)) this.wakeSpectators();
    if (this.clients.delete(id)) {
      this.ready = true;
      this.refresh();
    }
  }
  mute(id: number) {
    // A replacement may get the reconnect order before the first
    // location. Without a lens now, a later location would start
    // streaming deltas against a baseline the guest never received.
    this.lens(id).muted = true;
    this.ready = true;
    if (this.living.local(id, DOWN)) this.wakeSpectators();
  }
  unmute(id: number) {
    const lens = this.clients.get(id);
    if (!lens?.muted) return false;
    // The viewer is on a new channel. It has no baseline, so send all
    // currently visible objects once before resuming incremental updates.
    lens.wire = new VisualSender();
    lens.events = [];
    this.ready = lens.ready = true;
    lens.muted = false;
    return true;
  }
  updateMap(area: number, tiles: MapTiles) {
    this.minimap.update(area, tiles);
    this.ready = this.mapChanged = true;
  }
  receive(stream: Stream) {
    const c = this.sectors[stream.area];
    if (!c) throw Error("Unknown publisher");
    store(c, stream, this.wanted[stream.area]);
    for (const [id, lens] of this.clients) {
      if (lens.muted) continue;
      if (lens.area === stream.area || (lens.watching && stream.patches.some((p) => has(lens.mask, p.page))))
        this.ready = lens.ready = true;
      for (const e of stream.events) {
        if (lens.events.length >= 1024) break;
        if (e.who !== id && (!watchEvent(lens.mask, e) || e.type === "error")) continue;
        // In a packed fight, preserve personal feedback and major events
        // over another distant tracer or pellet.
        if (lens.events.length >= 56 && e.who !== id && (e.type === "fire" || e.type === "hit")) continue;
        lens.events.push(e);
      }
    }
  }
  private wakeSpectators() {
    this.ready = true;
    for (const lens of this.clients.values()) if (lens.me?.[5] === 0) lens.ready = true;
  }
  rescue(peer: number, id: number, position?: Rescue) {
    if (this.directory.seats.get(id) !== peer || peer === this.own) return;
    if (position) this.fallen.set(id, position);
    else this.fallen.delete(id);
  }
  location(peer: number, id: number, page: number) {
    if (this.living.receive(peer, id, page)) this.wakeSpectators();
  }
  cycle(id: number, direction: -1 | 1) {
    const lens = this.clients.get(id);
    if (!lens || lens.muted || lens.me?.[5] !== 0 || !lens.watching) return;
    // At most one camera change per delivered frame, even on key repeat.
    lens.cycle = direction;
    this.ready = lens.ready = true;
  }
  private body(id: number, lens: Spectator) {
    const home = this.sectors[lens.area];
    if (!home || lens.bodyPage === undefined) return;
    const k = key(PLAYER, id);
    const current = home.pages.get(lens.bodyPage)?.get(k);
    if (current?.[18] === lens.generation) return current;
    for (const [page, rows] of home.pages) {
      const row = rows.get(k);
      if (row?.[18] !== lens.generation) continue;
      lens.bodyPage = page;
      return row;
    }
  }
  private focus(id: number, page: number, visible: Mask) {
    const k = key(PLAYER, id);
    let result: Focus | undefined;
    // Two areas can share a page during a handoff. Prefer the newer owner.
    for (let area = 0; area < this.sectors.length; area++) {
      const row = this.sectors[area].pages.get(page)?.get(k);
      if (row && (!result || row[18] > result.row[18])) result = { area, row };
    }
    // The regular view can show a crossing before the coarse page hint.
    // Use the pose we already have instead of waiting for a round trip.
    if (!result) {
      for (let area = 0; area < this.sectors.length; area++)
        for (const [p, rows] of this.sectors[area].pages) {
          if (!has(visible, p)) continue;
          const row = rows.get(k);
          if (row && (!result || row[18] > result.row[18])) result = { area, row };
        }
    }
    return result;
  }
  flush(force = false) {
    this.ready = false;
    const mapChanged = this.mapChanged;
    this.mapChanged = false;
    let changed = false;
    // Read every served player's own committed row first. Two deaths in
    // the same step must never make the viewers start watching each other.
    let watching: Set<number> | undefined;
    let updated = false;
    let rescues: Map<number, Rescue | undefined> | undefined;
    for (const [id, lens] of this.clients) {
      if (lens.muted) continue;
      if (lens.ready) {
        const me = (lens.me = this.body(id, lens));
        // Keep the live view around a fallen player until the countdown ends.
        // A restored spectator has no new death to announce.
        if (me) {
          if (this.fallen.has(id) !== !me[5]) {
            const position = me[5] ? undefined : { id, x: me[0], y: me[1] };
            if (position) this.fallen.set(id, position);
            else this.fallen.delete(id);
            (rescues ??= new Map()).set(id, position);
          }
          if (me[5]) lens.watchAt = undefined;
          else if (this.living.page(id) !== undefined)
            lens.watchAt = this.sectors[lens.area].tick + SPECTATE_TICKS;
          if (this.living.local(id, me[5] ? lens.bodyPage! : DOWN)) updated = true;
        }
      }
      if (lens.me?.[5] === 0) watching ??= new Set();
    }
    if (rescues) this.cb.rescue?.(rescues);
    if (updated && watching) this.wakeSpectators();
    for (const [id, lens] of this.clients) {
      const me = lens.me;
      if (lens.muted || !me) continue;
      if (!lens.ready && !lens.pending && (!force || !lens.events.length)) {
        // Let nearby updates from different areas share the next camera
        // frame. Still refresh a completely stationary camp on that flush.
        if (mapChanged) this.ready = lens.pending = true;
        if (lens.watching) watching?.add(lens.watching);
        continue;
      }
      const spectateIn = Math.max(0, (lens.watchAt ?? 0) - this.sectors[lens.area].tick);
      const target = me[5] || spectateIn ? 0 : chooseTarget(this.living.ids, lens.watching, lens.cycle);
      lens.cycle = undefined;
      if (target !== (lens.watching ?? 0)) {
        lens.watching = target || undefined;
        changed = true;
      }
      let focus: Focus | undefined;
      let x = me[0],
        y = me[1];
      if (target) {
        watching!.add(target);
        const page = this.living.page(target)!;
        focus = this.focus(target, page, lens.mask);
        // An unseen teammate may be on the opposite side of the arena.
        // Subscribe around their page, then follow their actual sprite.
        const r = pages[page];
        x = focus ? focus.row[0] : ((r.left + r.right) * S) / 2;
        y = focus ? focus.row[1] : ((r.top + r.bottom) * S) / 2;
      }
      if ((lens.x !== x || lens.y !== y) && this.center(lens, x, y)) changed = true;
      lens.ready = false;
      // Keep the last complete picture when switching camps or waiting
      // for a handoff. Never hold the first downed frame or a revival.
      if (!force && target && !focus?.row[5] && lens.shown && lens.shown.actor !== id) {
        const tick = this.sectors[lens.area].tick;
        lens.waitingSince ??= tick;
        if (tick - lens.waitingSince < HZ / 2) {
          lens.events = lens.events.filter((e) => e.who === id);
          continue;
        }
      }
      lens.waitingSince = undefined;
      if (!force && this.cb.busyViewer?.(id)) {
        // Follow page changes through backpressure without advancing the
        // delta baseline until the viewer can actually receive the frame.
        lens.events = [];
        lens.pending = true;
        continue;
      }
      lens.pending = false;
      const frame = sample(id, lens, this.sectors, this.directory, focus);
      if (!frame) continue;
      frame.minimap = this.minimap.current;
      frame.bird = lens.bird;
      if (me[5] && this.fallen.size) frame.rescue = nearestRescue(this.fallen.values(), me[0], me[1]);
      frame.spectateIn = spectateIn;
      frame.canCycle = !!target && this.living.ids.length > 1;
      this.cb.deliver(id, (tag) => lens.wire.encode(tag, frame));
      lens.events = [];
    }
    this.living.flush(watching);
    if (changed) this.refresh();
  }
  neighbors(focus: number[], space?: number[]): Fringe {
    const b = this.bounds;
    const ring = emptyFringe();
    ring.focus = focus;
    ring.space = space;
    if (!b) return ring;
    // These pages already travel for nearby players. Only materialize the
    // extra zombie positions once turrets unlock. Collision still uses 3 tiles.
    const turret = equipment[TURRET];
    for (let i = 0; i < this.sectors.length; i++)
      if (i !== this.own) {
        const c = this.sectors[i];
        const reach = c.wave > turret.after ? turret.range / S : 3;
        for (const [p, rows] of c.pages)
          if (has(this.fringe, p)) {
            for (const [k, a] of rows) {
              const id = identity(k);
              if (kind(k) === PLAYER && distance(b, grid(a[0]), grid(a[1])) <= PLAYER_FRINGE)
                ring.players.push(player(id, a, c.tick));
              else if (kind(k) === ZOMBIE) {
                const gap = distance(b, a[0] % COLS, Math.floor(a[0] / COLS));
                if (gap > 0 && gap <= reach) ring.zombies.push(zombie(id, a, c.tick));
              } else if (kind(k) === CRATE && distance(b, id % COLS, Math.floor(id / COLS)) <= 1)
                ring.crates.push({ ...tileCenter(id), end: a[0] });
            }
          }
      }
    return ring;
  }
}

export type LocalView = {
  w: World;
  minimap?: MapTiles;
  events: Effect[];
  ack?: number;
  watching?: Player;
  rescue?: Rescue;
  spectateIn?: number;
  canCycle?: boolean;
};
const complete = (p: Picture): World => ({
  ...p,
  tick: 0,
  seed: 0,
  wave: 0,
  peak: 0,
  spawning: 0,
  spawned: 0,
  countdown: 0,
  intermission: 0,
  kills: 0,
  packs: 0,
  friendlyFire: false,
  nextId: 1,
  over: false,
});

// This is the entire ordinary client. It cannot run the horde, roll a
// drop or accept a score. The last fighter remains visible between the
// source removing it and the destination publishing its first update.
export class Viewer {
  private raw: VisualReceiver;
  private mask: Mask = empty();
  private dirty = false;
  private wave = -1;
  private score?: Score;
  constructor(id: number) {
    this.raw = new VisualReceiver(id);
  }
  reset(id: number) {
    this.raw = new VisualReceiver(id);
    this.dirty = false;
  }
  follow(mask: Mask) {
    if (same(mask, this.mask)) return false;
    this.mask = mask;
    return true;
  }
  summary(s: Score) {
    this.score = s;
    if (s.over) this.dirty = true;
  }
  receive(r: Reader) {
    this.raw.apply(r);
    this.dirty = true;
  }
  get position() {
    return this.raw.me;
  }
  get pageCount() {
    let n = 0;
    for (let i = 0; i < PAGES; i++) if (has(this.mask, i)) n++;
    return n;
  }
  draw(): LocalView | undefined {
    const { raw, score: s } = this;
    if (!raw.me || !s || !this.dirty) return;
    this.dirty = false;
    const w = complete(raw.snapshot());
    // Unlike moving markers, a destroyed prop never becomes solid again.
    // Keep distant wrecks visible when their camera pages fall out of view.
    if (raw.minimap)
      for (const id of raw.minimap.destroyed) (w.propDamage ??= {})[id] = propAt[id]!.hp;
    w.tick = s.endedAt ?? raw.tick;
    w.kills = s.kills;
    w.packs = raw.me.packs;
    w.peak = s.peak;
    w.over = s.over;
    w.wave = s.over ? s.wave : raw.wave;
    w.intermission = raw.rest;
    if (this.wave >= 0 && this.wave !== w.wave) raw.events.push({ type: "wave", x: 0, y: 0 });
    this.wave = w.wave;
    w.spawning = Math.max(0, s.left - w.zombies.length);
    const events = raw.events;
    raw.events = [];
    const frame: LocalView = { w, events, ack: raw.ack, minimap: raw.minimap };
    if (raw.rescue && raw.me.health && !w.over) frame.rescue = raw.rescue;
    if (raw.spectateIn && !w.over) frame.spectateIn = raw.spectateIn;
    if (raw.watching && !w.over) {
      frame.watching = w.players.find((p) => p.id === raw.watching && p.health > 0);
      frame.canCycle = raw.canCycle;
    }
    return frame;
  }
}
