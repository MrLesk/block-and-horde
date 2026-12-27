import { ACTIVE_LIMIT, BUILD_TILES, COLS, ROWS, grid, rocketPoint, type World } from "../game.ts";
import { mix } from "../areas.ts";
import {
  Directory,
  type Rect,
  type Layout,
  contains,
  distance,
  size,
  targetRegions,
  validLayout,
  areaBoundary,
  cutsX,
  cutsY,
} from "./layout.ts";
import { assignProps, distribute, rowCount, tile, type Copy, type Data, type LocalCount } from "./state.ts";
import { transferable } from "./replacement.ts";

// Only membership, load, an optional suggested cut and per-neighbor sequence
// numbers leave an area. No inventory or actor positions go through the room.
type Count = { people: number[]; down: number; busy: number; zombies: number };
type Cut = { rects: [Rect, Rect]; half: [Count, Count] };
export type Seal = {
  area: number;
  index: number;
  wave: number;
  rest: boolean;
  edges: [number, number, number][];
  count: Count;
  cut?: Cut;
};
export type Change = {
  growing: boolean;
  keep: number;
  other: number;
  // In a growth each parent gives one half to a new area. New areas
  // are numbered consecutively from "other" in this order.
  splits: number[];
  homes: [number, number][];
  counts: LocalCount[];
  free: number;
};
export type Edit = { layout: Layout; change: Change; sources: number[] };
export type Preview = Pick<Edit, "layout"> & Pick<Change, "keep" | "other" | "splits">;
function count(w: World, m: Data): Count {
  const c = rowCount(w, m);
  return { people: w.players.map((p) => p.id), down: c.down, busy: c.busy, zombies: w.zombies.length };
}
function load(c: Count, r: Rect) {
  return 60 * c.people.length + 3 * c.zombies + size(r) * 0.28;
}
function divide(w: World, r: Rect): World {
  const within = (p: { x: number; y: number }) => contains(r, grid(p.x), grid(p.y));
  return {
    ...w,
    players: w.players.filter(within),
    zombies: w.zombies.filter((z) => contains(r, z.x, z.y)),
    walls: w.walls.filter((b) => contains(r, b.x, b.y)),
    crates: w.crates.filter(within),
    grenades: w.grenades.filter(within),
    rockets: w.rockets.filter((b) => within(rocketPoint(b, w.tick))),
  };
}
// A local browser scores only cuts inside its own rectangle. Avoid cutting
// through fighters when the work on the two sides would be similar.
function suggest({ w, m }: Copy, r: Rect): Cut | undefined {
  let best = Infinity,
    cut: Cut | undefined;
  for (const vertical of [true, false]) {
    const length = vertical ? COLS : ROWS,
      steps = vertical ? cutsX : cutsY;
    for (let i = 1; i < steps; i++) {
      const at = areaBoundary(i, length, steps);
      if (vertical ? at <= r.left || at >= r.right : at <= r.top || at >= r.bottom) continue;
      const a = vertical ? { ...r, right: at } : { ...r, bottom: at };
      const b = vertical ? { ...r, left: at } : { ...r, top: at };
      const x = count(divide(w, a), m),
        y = count(divide(w, b), m);
      const near = w.players.filter((p) => Math.abs(grid(vertical ? p.x : p.y) - at + 0.5) <= 1).length;
      const width = vertical ? Math.min(at - r.left, r.right - at) : Math.min(at - r.top, r.bottom - at);
      const span = vertical ? r.bottom - r.top : r.right - r.left;
      const score = Math.max(load(x, a), load(y, b)) + near * 7 + (span / width) * 5;
      if (score >= best) continue;
      best = score;
      cut = { rects: [a, b], half: [x, y] };
    }
  }
  return cut;
}
export function sealed(
  area: number,
  index: number,
  copy: Copy,
  bounds: Rect,
  grow: boolean,
  preview?: Preview,
): Seal {
  const { w, m } = copy,
    edges: Seal["edges"] = [];
  for (const id of new Set([...Object.keys(m.sent), ...Object.keys(m.seen)]))
    edges.push([+id, m.sent[+id] ?? 0, m.seen[+id] ?? 0]);
  let cut: Cut | undefined;
  if (grow && !preview) cut = suggest(copy, bounds);
  else if (grow && preview?.splits.includes(area)) {
    const a = preview.layout.regions[area],
      b = preview.layout.regions[preview.other + preview.splits.indexOf(area)];
    cut = { rects: [a, b], half: [count(divide(w, a), m), count(divide(w, b), m)] };
  }
  return { area, index, wave: w.wave, rest: !!w.intermission, edges, count: count(w, m), cut };
}
function union(a: Rect, b: Rect): Rect | undefined {
  const r = {
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom),
  };
  if (size(r) === size(a) + size(b)) return r;
}

const natural = (x: number) => Number.isSafeInteger(x) && x >= 0;
function validCount(c: Count, cap: number) {
  return (
    !!c &&
    [c.down, c.busy, c.zombies].every(natural) &&
    c.zombies <= ACTIVE_LIMIT &&
    Array.isArray(c.people) &&
    c.people.length <= cap &&
    c.people.every(natural) &&
    new Set(c.people).size === c.people.length &&
    c.down <= c.people.length
  );
}
export function validSeal(s: Seal, d: Directory, id: number) {
  const n = d.layout.regions.length;
  if (
    !s ||
    !natural(s.area) ||
    s.area >= n ||
    d.layout.workers[s.area] !== id ||
    !natural(s.index) ||
    !natural(s.wave) ||
    typeof s.rest !== "boolean" ||
    !validCount(s.count, d.seats.size) ||
    s.count.people.some((id) => !d.seats.has(id)) ||
    !Array.isArray(s.edges) ||
    s.edges.length > n ||
    !s.edges.every(
      (a) => Array.isArray(a) && a.length === 3 && a.every(natural) && a[0] < n && a[0] !== s.area,
    ) ||
    new Set(s.edges.map((row) => row[0])).size !== s.edges.length
  )
    return false;
  if (s.cut) {
    const { rects: r, half: h } = s.cut;
    if (
      !Array.isArray(r) ||
      r.length !== 2 ||
      !r.every(
        (b) => b && [b.left, b.right, b.top, b.bottom].every(natural) && b.left < b.right && b.top < b.bottom,
      ) ||
      !Array.isArray(h) ||
      h.length !== 2 ||
      !h.every((c) => validCount(c, d.seats.size))
    )
      return false;
    const rect = union(r[0], r[1]),
      parent = d.layout.regions[s.area];
    if (
      !rect ||
      rect.left !== parent.left ||
      rect.right !== parent.right ||
      rect.top !== parent.top ||
      rect.bottom !== parent.bottom
    )
      return false;
    // A duplicated player ID on opposite sides would overwrite a home
    // address. A missing zombie would grant the new areas a spare slot.
    const people = new Set(s.count.people);
    for (const half of h) for (const id of half.people) if (!people.delete(id)) return false;
    if (
      people.size ||
      h[0].down + h[1].down !== s.count.down ||
      h[0].zombies + h[1].zombies !== s.count.zombies
    )
      return false;
  }
  return true;
}
// Accept only a consistent cut. A local "empty" status can be stale if a
// transfer was still in flight. Compare both ends of every directed pair.
export function settled(seals: Seal[], d: Directory) {
  const n = d.layout.regions.length;
  if (seals.length !== n) return false;
  const seen = new Set<number>(),
    sent = new Map<number, number>(),
    got = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const s = seals[i];
    if (!s || s.area !== i || s.wave !== seals[0].wave || s.rest !== seals[0].rest) return false;
    for (const id of s.count.people) {
      if (seen.has(id) || !d.seats.has(id)) return false;
      seen.add(id);
    }
    for (const [a, tx, rx] of s.edges) {
      if (tx) sent.set(i * n + a, tx);
      if (rx) got.set(a * n + i, rx);
    }
  }
  return (
    seen.size === d.seats.size && got.size === sent.size && [...sent].every(([k, n]) => got.get(k) === n)
  );
}

export function editLayout(
  d: Directory,
  rows: Seal[],
  pool: number[],
  room: number,
  growing: boolean,
  requested?: Preview | "propose",
): Edit | undefined {
  const approximate = requested === "propose",
    preview = approximate ? undefined : requested;
  if (!approximate && !settled(rows, d)) return;
  const regions = d.layout.regions.slice(),
    n = regions.length,
    workers = d.layout.workers.slice(0, n);
  if (workers.some((id) => !pool.includes(id))) return;
  const summaries = rows.map((s) => s.count);
  let keep = -1,
    other = n;
  const splits: number[] = [];
  if (growing) {
    const spare = pool.filter((id) => !workers.includes(id));
    const need = Math.min(spare.length, Math.max(1, targetRegions(d.seats.size) - n));
    // Each donor can upload one region in parallel with every other
    // donor. During a join burst the map can double in one pause.
    const rank =
      preview?.splits ??
      rows
        .filter((s) => s.cut)
        .sort((a, b) => load(b.count, regions[b.area]) - load(a.count, regions[a.area]) || a.area - b.area)
        .slice(0, need)
        .map((s) => s.area);
    if (!rank.length || rank.length > need || new Set(rank).size !== rank.length) return;
    for (const parent of rank) {
      const cut = rows[parent]?.cut;
      const next = preview?.layout.workers[workers.length] ?? spare[splits.length];
      if (!cut || !next || !spare.includes(next) || workers.includes(next)) return;
      splits.push(parent);
      workers.push(next);
      regions[parent] = cut.rects[0];
      regions.push(cut.rects[1]);
      summaries[parent] = cut.half[0];
      summaries.push(cut.half[1]);
    }
    keep = splits[0];
  } else {
    if (n <= 2) return;
    let best = Infinity;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (preview && (preview.keep !== i || preview.other !== j)) continue;
        if (!union(regions[i], regions[j])) continue;
        const value = load(summaries[i], regions[i]) + load(summaries[j], regions[j]);
        if (value < best) {
          best = value;
          keep = i;
          other = j;
        }
      }
    if (keep < 0) return;
    const a = summaries[keep],
      b = summaries[other];
    summaries[keep] = {
      people: a.people.concat(b.people),
      down: a.down + b.down,
      busy: a.busy + b.busy,
      zombies: a.zombies + b.zombies,
    };
    regions[keep] = union(regions[keep], regions[other])!;
    function swapLast<T>(list: T[]) {
      if (other < n - 1) list[other] = list[n - 1];
      list.pop();
    }
    swapLast(summaries);
    swapLast(regions);
    swapLast(workers);
  }
  const sources = workers.slice();
  if (growing) for (const [offset, parent] of splits.entries()) sources[other + offset] = workers[parent];
  else sources[keep] = d.layout.workers[other];
  for (const id of [...d.layout.workers, ...pool]) {
    if (workers.length >= 4) break;
    if (!workers.includes(id) && pool.includes(id)) workers.push(id);
  }
  const homes = new Map<number, number>();
  const counts = summaries.map((c, i) => {
    for (const id of c.people) homes.set(id, i);
    return { users: c.people.length, down: c.down, focus: -1, kills: 0, busy: c.busy, space: 0 };
  });
  const free = ACTIVE_LIMIT - summaries.reduce((sum, c) => sum + c.zombies, 0);
  if (free < 0) return;
  const change = { growing, keep, other, splits, homes: [...homes], counts, free };
  if (preview) {
    if (
      keep !== preview.keep ||
      other !== preview.other ||
      !preview.layout.workers.every((id) => pool.includes(id))
    )
      return;
    if (!transferable(new Directory(preview.layout), sources)) return;
    return { layout: preview.layout, change, sources };
  }
  const layout: Layout = { workers, regions, seats: [] };
  const through = new Uint16Array(regions.length);
  for (const [id, old] of d.seats) {
    const home = homes.get(id) ?? (approximate ? old % regions.length : undefined);
    if (home === undefined) return;
    const self = workers.indexOf(id);
    let via = self;
    if (self < 0) {
      const fallback = workers.indexOf(d.layout.workers[old]);
      via = fallback >= 0 && fallback < regions.length ? fallback : home;
      if (growing && home >= other) via = home;
      if (!growing && id === sources[keep]) via = keep;
      through[via]++;
    }
    layout.seats.push([id, via]);
  }
  // Serve a fair share of nearby viewers even if they joined after the
  // original assignment. Keep the donor's direct path until installation.
  const limit = Math.ceil((layout.seats.length / regions.length) * 1.35);
  for (const pair of layout.seats) {
    const [id, via] = pair;
    if (workers.includes(id) || through[via] <= limit || (!growing && id === sources[keep])) continue;
    const next = through.indexOf(Math.min(...through));
    through[via]--;
    through[next]++;
    pair[1] = next;
  }
  if (!validLayout(layout, room) || !transferable(new Directory(layout), sources)) return;
  return { layout, change, sources };
}

function moved(w: World, tick: number): World {
  const dt = tick - w.tick;
  if (!dt) return w;
  return {
    ...w,
    tick,
    ...(w.lastDrop === undefined ? {} : { lastDrop: w.lastDrop + dt }),
    ...(w.combo && { combo: { ...w.combo, start: w.combo.start + dt } }),
    zombies: w.zombies.map((z) => ({ ...z, moved: z.moved + dt })),
    walls: w.walls.map((b) => ({ ...b, fuse: b.fuse ? b.fuse + dt : 0 })),
    grenades: w.grenades.map((g) => ({ ...g, end: g.end + dt })),
    rockets: w.rockets.map((r) => ({ ...r, start: r.start + dt, end: r.end + dt })),
    crates: w.crates.map((c) => ({ ...c, end: c.end + dt })),
  };
}

function combine(left: World, right: World): World {
  const t = Math.max(left.tick, right.tick);
  const a = moved(left, t),
    b = moved(right, t);
  const latest = (a.lastDrop ?? -1) >= (b.lastDrop ?? -1) ? a : b;
  const combo = (a.combo?.start ?? -1) >= (b.combo?.start ?? -1) ? a.combo : b.combo;
  return {
    ...a,
    seed: mix(a.seed ^ b.seed),
    spawned: a.spawned + b.spawned,
    ...(latest.lastDrop !== undefined && { lastDrop: latest.lastDrop, lastTier: latest.lastTier }),
    ...(combo && { combo }),
    players: a.players.concat(b.players).sort((a, b) => a.id - b.id),
    zombies: a.zombies.concat(b.zombies),
    walls: a.walls.concat(b.walls),
    ...(b.propDamage && { propDamage: { ...a.propDamage, ...b.propDamage } }),
    crates: a.crates.concat(b.crates).sort((a, b) => a.end - b.end),
    grenades: a.grenades.concat(b.grenades).sort((a, b) => a.end - b.end),
    rockets: a.rockets.concat(b.rockets),
  };
}
function cutTickets(ids: Data["ids"], left: number, right: boolean) {
  const out: Data["ids"] = [];
  for (const [next, ordinal, count, hops] of ids) {
    const l = Math.min(left, count);
    left -= l;
    if (right && l < count) out.push([next + l, ordinal + l, count - l, hops]);
    if (!right && l) out.push([next, ordinal, l, hops]);
  }
  return out;
}

// Each old primary builds its own new state. Only the half that changes
// owner crosses the wire. The ledger stays in area zero, including any
// outstanding quota and team earnings. No other owner needs its contents.
export function reshape(part: Copy, area: number, d: Directory, change: Change, donor?: Copy): Copy {
  const { growing, counts, splits } = change;
  const index = growing ? (area >= change.other ? area - change.other : splits.indexOf(area)) : -1;
  const keep = growing ? splits[index] : change.keep;
  const other = growing ? change.other + index : change.other;
  const r = d.layout.regions[area],
    before = part.m;
  if (!r || !before || !!donor !== (!growing && area === keep) || counts.length !== d.layout.regions.length)
    throw Error("Invalid area edit");
  // Old outboxes may hold receipts still in flight. settled() proved
  // the recipient already stored the effect of every such message.
  let w = part.w,
    ids = before.ids,
    opening = before.opening;
  if (growing && index >= 0) {
    const right = Number(area === other);
    w = divide(w, r);
    const sizes = [d.sizes[keep], d.sizes[other]];
    ids = cutTickets(ids, distribute(part.w.spawning, sizes)[0], !!right);
    opening = distribute(opening, sizes)[right];
    if (right) w = { ...w, seed: mix(w.seed ^ area), spawned: 0 };
  } else if (donor) {
    w = combine(w, donor.w);
    ids = ids.concat(donor.m.ids);
    opening += donor.m.opening;
  }
  const cap = distribute(change.free, d.sizes)[area];
  const m: Data = {
    seen: {},
    sent: {},
    out: [],
    next: Object.fromEntries(change.homes),
    samples: {},
    generations: {},
    holds: {},
    departed: {},
    blasts: {},
    edges: {},
    serial: 0,
    ids,

    cap,
    opening,
    drain: 0,
    announced: 0,
    blocked: 0,
    clearance: 0,
  };
  for (const p of w.players) {
    if (m.next[p.id] !== area || d.player(p) !== area) throw Error("Player outside new area");
    const sample = before.samples[p.id] ?? donor?.m.samples[p.id];
    if (sample !== undefined) m.samples[p.id] = sample;
  }
  for (const source of donor ? [part, donor] : [part]) {
    for (const b of [...Object.values(source.m.edges), ...source.w.walls]) {
      if (!contains(r, b.x, b.y) && distance(r, b.x, b.y) <= BUILD_TILES) m.edges[tile(b.x, b.y)] = b;
    }
  }
  if (area === 0) {
    const prior = before.ledger;
    if (!prior) throw Error("Missing team counters");
    const base = prior.base + prior.counts.reduce((sum, c) => sum + c.kills, 0);
    m.ledger = {
      ...prior,
      base,
      revision: prior.revision + 1,
      ready: [],
      check: 0,
      waiting: [],
      counts: counts.map((c) => ({ ...c })),
    };
  }
  w = { ...w, kills: 0, spawning: ids.reduce((sum, c) => sum + c[2], 0) };
  assignProps(w, m, r, before.opened);
  return { w, m };
}
