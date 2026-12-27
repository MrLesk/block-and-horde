import { COLS, ROWS, grid, type World } from "../game.ts";
import { entrances, type Entrances } from "../spawn.ts";
import { mix } from "../areas.ts";
import { MAX_PLAYERS } from "../session.ts";

// Keep two candidate cuts per camera page on each axis as the arena grows.
export const PAGE_WIDTH = 7,
  PAGE_HEIGHT = 6,
  cutsX = (2 * COLS) / PAGE_WIDTH,
  cutsY = (2 * ROWS) / PAGE_HEIGHT;
// Tile coordinates. Right and bottom are exclusive.
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Layout = {
  regions: Rect[];
  // The first n workers lead the n regions. Extra workers keep spare copies
  // in small rooms. An ordinary player opens just one link, to a worker.
  workers: number[];
  seats: [number, number][];
  // Hold a disconnected player's seat during the room's reconnect grace.
  // A held seat never blocks opening the other gameplay connections.
  away?: number[];
};

export const MAX_REGIONS = 100;
export const playersPerRegion = 8;
export const targetRegions = (players: number) =>
  Math.min(MAX_REGIONS, Math.max(2, Math.ceil(players / playersPerRegion)));
// Every 2x2 footprint belongs to exactly one area, including during a split.
export const areaBoundary = (i: number, length: number, steps: number) =>
  2 * Math.round((i * length) / (2 * steps));
export const whole = { left: 0, top: 0, right: COLS, bottom: ROWS };
export const contains = (r: Rect, x: number, y: number) =>
  x >= r.left && x < r.right && y >= r.top && y < r.bottom;
export const size = (r: Rect) => (r.right - r.left) * (r.bottom - r.top);
export const intersects = (a: Rect, b: Rect, pad = 0) =>
  a.left < b.right + pad && b.left < a.right + pad && a.top < b.bottom + pad && b.top < a.bottom + pad;
export function distance(r: Rect, x: number, y: number) {
  return Math.max(0, r.left - x, x - r.right + 1, r.top - y, y - r.bottom + 1);
}

// A summed-area table makes it cheap to evaluate all legal cuts. There is
// always a cost for empty space. A camp can pull a split toward itself but
// cannot force the rest of the map onto one browser.
export function partition(w: World, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_REGIONS) throw Error("Invalid region count");
  const X = cutsX,
    Y = cutsY;
  const stride = COLS + 1;
  const load = new Float64Array(stride * (ROWS + 1));
  const inc = (x: number, y: number, n: number) => (load[x + 1 + (y + 1) * stride] += n);
  for (const p of w.players) inc(grid(p.x), grid(p.y), 64);
  for (const z of w.zombies) inc(z.x, z.y, 3);
  // Give empty land less weight per fighter so a crowded camp gets enough owners.
  const background = 0.1 + (w.players.length * 11 + w.zombies.length) / (ROWS * COLS);
  for (let y = 1; y <= ROWS; y++)
    for (let x = 1; x <= COLS; x++) {
      const i = x + y * stride;
      load[i] += background + load[i - 1] + load[i - stride] - load[i - stride - 1];
    }
  const corner = (x: number, y: number) => load[areaBoundary(x, COLS, X) + areaBoundary(y, ROWS, Y) * stride];
  const weight = (l: number, t: number, r: number, b: number) =>
    corner(r, b) + corner(l, t) - corner(l, b) - corner(r, t);
  const rects: Rect[] = [];
  function cut(l: number, t: number, r: number, b: number, n: number) {
    if (n === 1) {
      rects.push({
        left: areaBoundary(l, COLS, X),
        top: areaBoundary(t, ROWS, Y),
        right: areaBoundary(r, COLS, X),
        bottom: areaBoundary(b, ROWS, Y),
      });
      return;
    }
    const total = weight(l, t, r, b);
    let best = Infinity,
      at = 0,
      before = 0,
      vertical = false;
    for (const v of [true, false]) {
      const min = v ? l : t,
        max = v ? r : b,
        span = v ? b - t : r - l;
      for (let i = min + 1; i < max; i++) {
        const part = weight(l, t, v ? i : r, v ? b : i) / total;
        // A very narrow rectangle creates more border work than it saves.
        const k = Math.min(n - 1, (i - min) * span, Math.max(1, n - (max - i) * span, Math.round(n * part)));
        if (k < 1 || k > n - 1 || n - k > (max - i) * span) continue;
        const skew = Math.max((part * n) / k, ((1 - part) * n) / (n - k));
        const score =
          skew +
          (0.12 * span) / (max - min) +
          0.08 * Math.abs(1 - (2 * k) / n) +
          (0.015 * span) / Math.min(i - min, max - i);
        if (score < best) {
          best = score;
          at = i;
          before = k;
          vertical = v;
        }
      }
    }
    if (!before) throw Error("Map cannot be split");
    cut(l, t, vertical ? at : r, vertical ? b : at, before);
    cut(vertical ? at : l, vertical ? t : at, r, b, n - before);
  }
  cut(0, 0, X, Y, count);
  return rects;
}

export function assign(w: World, salt: number, candidates: number[], count: number): Layout {
  const regions = partition(w, count);
  if (count < 2 || count > candidates.length || new Set(candidates).size !== candidates.length)
    throw Error("Too few distinct workers");
  const eligible = candidates.slice(0, Math.min(candidates.length, Math.max(4, count)));
  // A deterministic rendezvous score breaks placement ties. A worker near
  // its own player can serve their controls with no extra network hop.
  const positions = new Map(w.players.map((p) => [p.id, p]));
  const workers: number[] = [];
  for (const rect of regions) {
    const key = mix(salt ^ (rect.left + rect.top * COLS));
    let winner = 0,
      high = -Infinity;
    for (const id of eligible) {
      const p = positions.get(id);
      if (!p || workers.includes(id)) continue;
      const rank = mix(key ^ id) / 0x100000000 - distance(rect, grid(p.x), grid(p.y)) / 12;
      if (rank > high) {
        winner = id;
        high = rank;
      }
    }
    if (!winner) throw Error("Worker absent from roster");
    workers.push(winner);
  }
  for (const id of eligible) if (!workers.includes(id)) workers.push(id);
  const layout: Layout = { regions, workers, seats: [] };
  const loads = new Uint16Array(count);
  const map = new Directory(layout);
  const mean = w.players.length / count;
  const limit = Math.max(2, Math.ceil(mean * 1.35));
  for (const p of w.players) {
    const home = workers.indexOf(p.id);
    let worker = home;
    if (home < 0) {
      // Keep the first view close to the fighter where possible. One
      // extra worker on the path also delays every confirmation. Charge
      // more for seats above the mean so a camp can still share upload.
      const owner = map.player(p),
        x = grid(p.x),
        y = grid(p.y);
      let best = Infinity;
      for (let i = 0; i < count; i++) {
        if (loads[i] >= limit) continue;
        const hops = owner === i ? 0 : map.linked(owner, i) ? 1 : 2;
        const extra = Math.max(0, loads[i] + 1 - mean);
        const cost = distance(regions[i], x, y) + loads[i] + 5 * hops + 16 * extra;
        if (cost < best) {
          best = cost;
          worker = i;
        }
      }
      loads[worker]++;
    }
    layout.seats.push([p.id, worker]);
  }
  return layout;
}

// The first area is the whole arena. The owner already has WebRTC
// paths to every guest. Up to three passive copies keep its journal even
// before there are enough volunteers to divide the simulation.
export function firstArea(owner: number, roster: number[], spares: number[]): Layout {
  const members = new Set(roster);
  if (!members.has(owner) || members.size !== roster.length) throw Error("Invalid initial roster");
  const workers = [owner];
  for (const id of spares) {
    if (members.has(id) && !workers.includes(id)) workers.push(id);
    if (workers.length === 4) break;
  }
  return {
    regions: [{ ...whole }],
    workers,
    seats: roster.map((id) => [id, Math.max(0, workers.indexOf(id))]),
  };
}

export function validLayout(value: Layout, owner: number) {
  if (!Array.isArray(value?.regions) || !Array.isArray(value?.workers) || !Array.isArray(value?.seats))
    return false;
  const { regions, workers, seats } = value;
  const id = (v: number) => Number.isSafeInteger(v) && v > 0 && v <= 0xffffffff;
  if (
    regions.length < 1 ||
    (regions.length === 1 && workers[0] !== owner) ||
    regions.length > MAX_REGIONS ||
    workers.length < regions.length ||
    workers.length > Math.max(4, regions.length) ||
    workers.some((w) => !id(w) || (regions.length > 1 && w === owner)) ||
    new Set(workers).size !== workers.length ||
    seats.length > MAX_PLAYERS ||
    seats.length < workers.length + Number(regions.length > 1)
  )
    return false;
  const seen = new Set<number>();
  for (const pair of seats) {
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [who, index] = pair;
    if (
      !id(who) ||
      seen.has(who) ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= workers.length ||
      (workers.includes(who) && workers[index] !== who) ||
      (regions.length === 1 && index !== 0 && workers[index] !== who)
    )
      return false;
    seen.add(who);
  }
  if (!seen.has(owner) || workers.some((w) => !seen.has(w))) return false;
  if (
    value.away !== undefined &&
    (!Array.isArray(value.away) ||
      value.away.length > seen.size ||
      value.away.some((id) => !seen.has(id) || id === owner || workers.includes(id)) ||
      new Set(value.away).size !== value.away.length)
  )
    return false;
  let tiles = 0;
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (
      !r ||
      ![r.left, r.right, r.top, r.bottom].every((n) => Number.isInteger(n) && n % 2 === 0) ||
      r.left < 0 ||
      r.top < 0 ||
      r.right > COLS ||
      r.bottom > ROWS ||
      r.left >= r.right ||
      r.top >= r.bottom ||
      regions.slice(0, i).some((s) => intersects(s, r))
    )
      return false;
    tiles += size(r);
  }
  return tiles === COLS * ROWS;
}

// A published update must exist on at least one browser in every set
// that may restore it. With three backups, any two acknowledgements
// intersect any two surviving reports. With fewer peers we require one
// acknowledgement and every assigned backup if the primary disappears.
export const requiredSaves = (copies: number) => (copies >= 3 ? 2 : Math.min(1, copies));
export const requiredReports = (copies: number) => copies - requiredSaves(copies) + 1;

export class Directory {
  readonly layout: Layout;
  readonly seats: Map<number, number>;
  readonly tiles = new Uint8Array(COLS * ROWS);
  readonly entrances: Entrances[];
  readonly edgeCounts: number[];
  readonly width: number;
  readonly mesh: boolean;
  constructor(layout: Layout) {
    this.layout = layout;
    // Anchor each slot to the fixed grid. Growing from e.g. 81 to 82
    // areas must not move all existing workers into different columns.
    // The short final row still has a route to every other row.
    this.width = Math.ceil(Math.sqrt(MAX_REGIONS));
    this.mesh = layout.workers.length <= 12;
    this.seats = new Map(layout.seats);
    layout.regions.forEach((rect, i) => {
      for (let y = rect.top; y < rect.bottom; y++)
        this.tiles.fill(i, y * COLS + rect.left, y * COLS + rect.right);
    });
    // Region boundaries are even, so all four cells of a giant share an owner.
    this.entrances = layout.regions.map(() => ({ single: [], giant: [] }));
    for (const i of entrances.single) this.entrances[this.tiles[i]].single.push(i);
    for (const i of entrances.giant) this.entrances[this.tiles[i]].giant.push(i);
    this.edgeCounts = this.entrances.map((e) => e.single.length);
  }
  at(x: number, y: number) {
    return this.tiles[Math.min(COLS - 1, Math.max(0, x)) + Math.min(ROWS - 1, Math.max(0, y)) * COLS];
  }
  player(p: { x: number; y: number }) {
    return this.at(grid(p.x), grid(p.y));
  }
  backups(area: number) {
    const n = this.layout.workers.length;
    if (n === 1) return [];
    if (n === 2) return [1 - area];
    const list = [(area + 1) % n, (area + 2) % n];
    // The previous worker is already a direct neighbor on the ring.
    // Reuse that connection for the third copy.
    if (n >= 4) list.push((area + n - 1) % n);
    return list;
  }
  // With many regions a fully connected graph would need n(n-1)/2 links.
  // Connect each row and column, the replica ring and adjacent regions.
  // A packet needs at most one intermediate worker, even in a short last row.
  linked(a: number, b: number) {
    if (a === b) return false;
    const { workers, regions } = this.layout;
    if (regions.length === 1) return a === 0 || b === 0;
    return (
      this.mesh ||
      a % this.width === b % this.width ||
      Math.floor(a / this.width) === Math.floor(b / this.width) ||
      Math.min(Math.abs(a - b), workers.length - Math.abs(a - b)) <= 2 ||
      (a < regions.length && b < regions.length && intersects(regions[a], regions[b], 1))
    );
  }
  via(a: number, b: number) {
    if (a === b || this.linked(a, b)) return b;
    // Small-room standbys only have a link to the room owner.
    if (this.layout.regions.length === 1) return 0;
    const mid = a - (a % this.width) + (b % this.width);
    return mid < this.layout.workers.length ? mid : b - (b % this.width) + (a % this.width);
  }
  neighbors(id: number) {
    const { workers } = this.layout;
    const worker = workers.indexOf(id);
    if (worker < 0) {
      if (this.layout.away?.includes(id)) return [];
      const service = this.seats.get(id);
      return service === undefined ? [] : [workers[service]];
    }
    const result = workers.filter((_, i) => this.linked(worker, i));
    for (const [guest, i] of this.seats)
      if (i === worker && guest !== id && !this.layout.away?.includes(guest)) result.push(guest);
    return result;
  }
}
