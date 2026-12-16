import {
  ACTIVE_LIMIT,
  COLS,
  coord,
  grid,
  rocketPoint,
  type Command,
  type Gun,
  type Impact,
  type Player,
  type Rocket,
  type Wall,
  type World,
  type Zombie,
  type BlastKind,
} from "../game.ts";
import { mix } from "../areas.ts";
import { Directory, contains, distance, size } from "./layout.ts";

// Each area has a local clock. Timers on transferred entities are relative,
// so a peer being a couple of steps ahead never shortens a cooldown.
export type Ray = {
  who: number;
  gun: Gun;
  x: number;
  y: number;
  ux: number;
  uy: number;
  start: number;
  end: number;
  left: number;
  skip: number;
};
export type Project = Pick<Wall, "x" | "y" | "who" | "kind">;
export type Build = {
  key: number;
  project: Project;
  repair: boolean;
  cost: number;
  waiting: number[];
  reserved: number;
  donors: number[];
  retry: boolean;
};
export type LocalCount = {
  // kills and spending are cumulative in this layout. A crossing never
  // changes either value, even if one of the reports arrives much later.
  kills: number;
  spent: number;
  down: number;
  users: number;
  focus: number;
  busy: number;
  space: number;
};
export type Score = {
  wave: number;
  peak: number;
  count: number;
  kills: number;
  left: number;
  wood: number;
  over: boolean;
  endedAt?: number;
};
export type Ledger = {
  counts: LocalCount[];
  base: number;
  goal: number;
  credited: number;
  planks: number;
  nextId: number;
  ordinal: number;
  revision: number;
  ready: number[];
  supplies: number[];
  check: number;
  waiting: number[];
};
export type Gift =
  | { k: "credit"; n: number }
  | { k: "pickup"; x: number; y: number }
  | { k: "bite"; x: number; y: number; damage: number; kind?: number }
  | { k: "error"; msg: string };
export type Action =
  | { k: "spawn"; who: number; left: number }
  | {
      k: "arrive";
      p: Player;
      sample?: number;
      back?: number;
      held: number;
      generation: number;
      wave: number;
      rest: boolean;
    }
  | { k: "zombie"; z: Zombie; back?: number; age: number; stamps?: number[] }
  | { k: "free"; cell: number; actor: number }
  | { k: "rocket"; r: Rocket; tick: number }
  | { k: "ray"; ray: Ray }
  | { k: "impact"; z: number; x: number; y: number; who: number; gun: Gun; ux: number; uy: number }
  | { k: "blast"; token: number; hit: Impact; kind: BlastKind }
  | { k: "award"; who: number; gift: Gift }
  | { k: "offer"; cell: number; lucky: boolean }
  | { k: "drop"; cell: number }
  | { k: "spent"; cell: number }
  | { k: "claim"; who: number; x: number; y: number; cell: number; expires: number }
  | { k: "construct"; who: number; x: number; y: number; c: Command }
  | { k: "borrow"; key: number; need: number }
  | { k: "pledge"; key: number; n: number }
  | { k: "edge"; tile: number; wall?: Wall }
  | { k: "strike"; tile: number; force: number }
  | { k: "count"; report: LocalCount }
  | { k: "income"; n: number }
  | { k: "budget"; wave: number; peak: number; next: number; count: number; ordinal: number; fresh: boolean }
  | { k: "rehome"; next: number; count: number; ordinal: number; wave: number; hops: number; slots: number }
  | { k: "drain"; revision: number }
  | { k: "ready"; revision: number }
  | { k: "clear"; wave: number }
  | { k: "check"; check: number; count: number }
  | { k: "checked"; check: number; down: boolean }
  | { k: "end" };
export type Letter = { from: number; to: number; seq: number; phase: number; op: Action };
// Each wave has two ordered phases, fighting and the following break.
export const phase = (w: World) => w.wave * 2 + Number(!!w.intermission);
export type NumberMap = Record<number, number>;

export type Data = {
  seen: NumberMap;
  sent: NumberMap;
  out: Letter[];
  // A forwarding entry exists for a player who left this area. Score,
  // inventory and damage can follow the same route as the player.
  next: NumberMap;
  generations: NumberMap;
  samples: NumberMap;
  // A positive hold names a zombie. A negative hold counts departing
  // players, since more than one fighter may occupy the same tile.
  holds: NumberMap;
  departed: Record<number, [number, number]>;
  // A grenade in range of an in-flight zombie must not damage it twice.
  blasts: Record<number, number[]>;
  serial: number;
  jobs: Record<number, Build>;
  locks: NumberMap;
  edges: Record<number, Wall>;
  coins: number;
  spent: number;
  ids: [number, number, number, number][];
  // Each living or in-flight zombie uses one slot. Only its death can
  // free that slot, even if it dies far from where it was spawned.
  cap: number;
  opening: number;
  drain: number;
  announced: number;
  blocked: number;
  clearance: number;
  ledger?: Ledger;
};
export type Copy = { w: World; m: Data };

export const tile = (x: number, y: number) => x + COLS * y;
export const pixelTile = (x: number, y: number) => tile(grid(x), grid(y));
export const tileCenter = (i: number) => ({ x: coord(i % COLS), y: coord(Math.floor(i / COLS)) });
// The low four bits are the best available spawn distance, capped
// at ten. The next two indicate pending spawns and free active slots.
// The upper bits advertise available planks up to one wall's cost.
// Stale hints cannot grant a spawn slot or spend a plank.
export const TICKETS = 16,
  SLOTS = 32,
  MAX_PLEDGE = 5;
export const offeredPlanks = (space: number) => space >>> 6;
export const MAX_HINT = MAX_PLEDGE * 64 + 63;
export const rowCount = (w: World, m: Data): LocalCount => {
  let living = 0,
    focus = -1;
  for (const p of w.players)
    if (p.health) {
      // Only the occupied cell is needed to attract a distant horde.
      if (!living) focus = pixelTile(p.x, p.y);
      living++;
    }
  return {
    kills: w.kills,
    spent: m.spent,
    down: w.players.length - living,
    users: w.players.length,
    focus,
    space:
      m.clearance |
      (w.spawning ? TICKETS : 0) |
      (m.cap > 0 ? SLOTS : 0) |
      (Math.min(m.coins, MAX_PLEDGE) << 6),
    busy:
      w.spawning +
      w.zombies.length +
      w.grenades.length +
      w.rockets.length +
      Number(w.walls.some((b) => b.fuse > 0)),
  };
};
export function score(w: World, m: Data, count: number): Score {
  const b = m.ledger!;
  let kills = b.base,
    wood = b.planks;
  for (const area of b.counts) {
    kills += area.kills;
    wood -= area.spent;
  }
  return {
    wave: w.wave,
    peak: w.peak,
    count,
    kills,
    wood: Math.max(0, wood),
    left: Math.max(0, b.goal - kills),
    over: w.over,
    ...(w.over ? { endedAt: w.tick } : {}),
  };
}

// Largest remainder apportionment. Keep the sum exact, including a one
// plank reward and the last spawn of a wave.
export function distribute(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const values = weights.map((w) => (sum ? (w * total) / sum : total / weights.length));
  const out = values.map(Math.floor);
  const order = values.map((v, i) => ({ i, part: v - out[i] })).sort((a, b) => b.part - a.part || a.i - b.i);
  const rest = total - out.reduce((a, b) => a + b, 0);
  for (let j = 0; j < rest; j++) out[order[j].i]++;
  return out;
}

export function quota(d: Directory, total: number, users: number[]) {
  // Spawn into space near a fight. A tiny packed camp still draws enemies
  // from outside it, and can never reserve the entire horde for one strip.
  const rects = d.layout.regions;
  const weight = rects.map((r) => {
    const x = (r.left + r.right - 1) / 2,
      y = (r.top + r.bottom - 1) / 2;
    let pull = 0;
    for (let i = 0; i < rects.length; i++)
      if (users[i]) pull += users[i] / (1 + (distance(rects[i], x, y) / 15) ** 2);
    return size(r) * (pull + 0.2);
  });
  return distribute(total, weight);
}

export function splitWorld(w: World, d: Directory): Copy[] {
  const { regions } = d.layout;
  const counts = regions.map(() => 0);
  const starts: NumberMap = {};
  for (const p of w.players) {
    starts[p.id] = d.player(p);
    counts[starts[p.id]]++;
  }
  const money = distribute(w.wood, counts),
    caps = distribute(Math.max(0, ACTIVE_LIMIT - w.zombies.length), regions.map(size));
  const quotas = quota(d, w.spawning, counts);
  let next = w.nextId,
    ordinal = w.spawned;
  const { pendingSpawns, ...base } = w;
  let range = 0,
    used = 0;
  const parts: Copy[] = regions.map((r, a) => {
    const part: World = {
      ...base,
      seed: mix(w.seed ^ (a + 1)),
      kills: 0,
      wood: money[a],
      spawning: quotas[a],
      spawned: 0,
      players: w.players.filter((p) => starts[p.id] === a).map((p) => ({ ...p })),
      zombies: w.zombies.filter((z) => contains(r, z.x, z.y)).map((z) => ({ ...z })),
      walls: w.walls.filter((b) => contains(r, b.x, b.y)).map((b) => ({ ...b })),
      grenades: w.grenades.filter((b) => d.player(b) === a).map((b) => ({ ...b })),
      rockets: w.rockets.filter((b) => d.player(rocketPoint(b, w.tick)) === a).map((b) => ({ ...b })),
      crates: w.crates.filter((b) => d.player(b) === a).map((b) => ({ ...b })),
    };
    // Consume any gaps from a recovered world before the ordinary tail.
    const ids: Data["ids"] = [];
    for (let left = quotas[a]; left > 0;) {
      const gap = pendingSpawns?.[range];
      const n = gap ? Math.min(left, gap[1] - used) : left;
      ids.push([next, gap ? gap[0] + used : ordinal, n, 0]);
      next += n;
      ordinal += n;
      left -= n;
      if (gap && (used += n) === gap[1]) {
        range++;
        used = 0;
      }
    }
    const m: Data = {
      seen: {},
      sent: {},
      out: [],
      next: { ...starts },
      generations: {},
      samples: {},
      holds: {},
      departed: {},
      blasts: {},
      serial: 0,
      jobs: {},
      locks: {},
      edges: {},
      coins: money[a],
      spent: 0,
      ids,
      cap: caps[a],
      opening: 0,
      drain: 0,
      announced: 0,
      blocked: 0,
      clearance: 0,
    };
    for (const b of w.walls)
      if (!contains(r, b.x, b.y) && distance(r, b.x, b.y) <= 2) m.edges[tile(b.x, b.y)] = { ...b };
    return { w: part, m };
  });
  parts[0].m.ledger = {
    counts: parts.map((p) => rowCount(p.w, p.m)),
    base: w.kills,
    goal: w.kills + w.spawning + w.zombies.length,
    credited: w.kills,
    planks: w.wood,
    nextId: next,
    ordinal,
    revision: 0,
    ready: [],
    supplies: w.crates.map((c) => pixelTile(c.x, c.y)),
    check: 0,
    waiting: [],
  };
  return parts;
}

// Messages are part of the sending area's checkpoint until the receiving
// area has committed them. One increasing sequence per directed pair
// replaces a room-wide log and a growing set of processed IDs.
export class Mail {
  readonly data: Data;
  readonly area: number;
  private first = 0;
  private local: Action[] = [];
  readonly changed = new Set<number>();
  private w: World;
  private waiting: Letter[] = [];
  constructor(area: number, m: Data, w: World) {
    this.area = area;
    this.data = m;
    this.w = w;
  }
  get delayed() {
    return this.waiting.length;
  }
  post(to: number, op: Action) {
    if (to === this.area) {
      this.local.push(op);
      return;
    }
    const m = this.data;
    const seq = (m.sent[to] = (m.sent[to] ?? 0) + 1);
    m.out.push({ from: this.area, to, seq, phase: phase(this.w), op });
  }
  flush(apply: (from: number, op: Action) => void) {
    for (let i = 0; i < this.local.length; i++) {
      if (i > 10000) throw Error("Local delivery loop");
      apply(this.area, this.local[i]);
    }
    this.local.length = 0;
  }
  // A fast neighbor can send the next wave's enemies before the budget
  // reaches this area. Leave those letters unacknowledged at the sender.
  // Its durable copy suffices if either side fails while waiting. Area 0
  // sends the phase transitions in order on its own reliable channel.
  receive(incoming: Letter[], apply: (from: number, op: Action) => void) {
    const queued = this.waiting.length ? this.waiting.concat(incoming) : incoming;
    if (queued.length > 30000) throw Error("Too many pending events");
    this.waiting = [];
    let held: Set<number> | undefined;
    for (const e of queued) {
      // If a budget lands between two letters from the same sender,
      // neither letter can pass the other, even within a single batch.
      if (e.from !== 0 && (e.phase > phase(this.w) || held?.has(e.from))) {
        (held ??= new Set()).add(e.from);
        this.waiting.push(e);
      } else this.accept(e, apply);
    }
    // A transition late in this batch may unblock earlier letters.
    if (this.waiting.length) {
      const delayed = this.waiting;
      this.waiting = [];
      for (const e of delayed) {
        if (e.phase > phase(this.w)) this.waiting.push(e);
        else this.accept(e, apply);
      }
    }
  }
  private accept(letter: Letter, apply: (from: number, op: Action) => void) {
    const { from, to, seq, op } = letter;
    const seen = this.data.seen[from] ?? 0;
    if (to !== this.area || from === to || !Number.isSafeInteger(seq) || seq < 1)
      throw Error("Invalid area message");
    this.changed.add(from);
    if (seq <= seen) return false;
    if (seq !== seen + 1) throw Error("Gap in area messages");
    this.data.seen[from] = seq;
    apply(from, op);
    return true;
  }
  acknowledge(to: number, seq: number) {
    const m = this.data;
    if (!Number.isSafeInteger(seq) || seq < 0 || seq > (m.sent[to] ?? 0))
      throw Error("Invalid acknowledgement");
    let j = 0,
      removed = 0;
    for (let i = 0; i < m.out.length; i++) {
      const e = m.out[i];
      if (e.to === to && e.seq <= seq) {
        if (i < this.first) removed++;
        continue;
      }
      m.out[j++] = e;
    }
    m.out.length = j;
    this.first -= removed;
  }
  batch() {
    const out = this.data.out.slice(this.first);
    this.first = this.data.out.length;
    const ack: [number, number][] = Array.from(this.changed, (to) => [to, this.data.seen[to]]);
    this.changed.clear();
    return { out, ack };
  }
}
