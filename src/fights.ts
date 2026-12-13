import { COLS, H, HZ, S, W, type Effect, type Player } from "./game.ts";
import { AREA_COLS, AREA_ROWS, areaOf } from "./area-address.ts";

type Fighter = Pick<Player, "id" | "x" | "y">;
export type Fight = {
  id: number;
  members: number[];
  areas: number[];
  // Center of the fighters in map tiles. An ID follows a group across tile boundaries.
  x: number;
  y: number;
  shared: number;
  from: number[];
};
// Subdivide each fixed area exactly. A bucket must never straddle an address.
const width = 4 * AREA_COLS;
const height = 3 * AREA_ROWS;
const cells = width * height;
const cell = (x: number, y: number) => Math.floor((x * width) / W) + width * Math.floor((y * height) / H);
const memory = 4 * HZ;
type Contact = { last: number; previous: number };
type Bucket = {
  x: number;
  y: number;
  members: number[];
  prior?: number;
  root: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};

// Keep sparse observations of successful interactions. A single blast can
// hit many targets on one step. It still counts as one visit to a horde.
export class Fights {
  private contacts = new Map<number, Map<number, Contact>>();
  private previous = new Map<number, number>();
  private nextId = 1;

  private touch(key: number, id: number, tick: number) {
    let spot = this.contacts.get(key);
    if (!spot) this.contacts.set(key, (spot = new Map()));
    const contact = spot.get(id);
    if (!contact) spot.set(id, { last: tick, previous: -Infinity });
    else if (contact.last !== tick) {
      contact.previous = contact.last;
      contact.last = tick;
    }
  }

  observe(tick: number, events: readonly Effect[]) {
    for (const e of events) {
      if (!e.who) continue;
      if (e.type === "kill" || e.type === "hit") {
        if (e.zombie !== undefined) this.touch(-1 - e.zombie, e.who, tick);
        this.touch(cell(e.x, e.y), e.who, tick);
      } else if (e.type === "place" || e.type === "repair" || e.type === "remove") {
        this.touch(cells + Math.floor(e.x / S) + COLS * Math.floor(e.y / S), e.who, tick);
      }
    }
  }

  groups(tick: number, players: readonly Fighter[]): Fight[] {
    const buckets = new Map<number, Bucket>();
    const home = new Map<number, number>();
    for (const p of players) {
      const key = cell(p.x, p.y);
      let b = buckets.get(key);
      if (!b) {
        b = {
          x: 0,
          y: 0,
          members: [],
          root: key,
          left: p.x,
          right: p.x,
          top: p.y,
          bottom: p.y,
          prior: this.previous.get(p.id),
        };
        buckets.set(key, b);
      }
      b.left = Math.min(b.left, p.x);
      b.right = Math.max(b.right, p.x);
      b.top = Math.min(b.top, p.y);
      b.bottom = Math.max(b.bottom, p.y);
      b.x += p.x;
      b.y += p.y;
      b.members.push(p.id);
      if (b.prior !== this.previous.get(p.id)) b.prior = undefined;
      home.set(p.id, key);
    }

    const root = (key: number) => {
      let b = buckets.get(key)!;
      while (b.root !== key) {
        key = b.root = buckets.get(b.root)!.root;
        b = buckets.get(key)!;
      }
      return key;
    };
    const join = (a: number, b: number, nearby = false) => {
      const x = root(a),
        y = root(b);
      if (x === y) return;
      const left = buckets.get(Math.min(x, y))!,
        right = buckets.get(Math.max(x, y))!;
      const x0 = Math.min(left.left, right.left),
        x1 = Math.max(left.right, right.right);
      const y0 = Math.min(left.top, right.top),
        y1 = Math.max(left.bottom, right.bottom);
      // A chain of bystanders should not turn a map full of separate
      // fights into one component. Actual shared targets take priority.
      if (nearby && (x1 - x0 > 28 * S || y1 - y0 > 28 * S)) return;
      right.root = left.root;
      left.left = x0;
      left.right = x1;
      left.top = y0;
      left.bottom = y1;
    };

    // A logical address cannot have two owners. Nearby fighters across
    // an address boundary can still share one placement decision.
    const addresses = new Map<number, number>();
    for (const p of players) {
      const area = areaOf(p);
      const first = addresses.get(area);
      const k = home.get(p.id)!;
      if (first === undefined) addresses.set(area, k);
      else if (first !== k) join(first, k);
    }

    const shared: number[] = [];
    for (const [key, spot] of this.contacts) {
      let first: number | undefined,
        count = 0;
      for (const [id, contact] of spot) {
        const k = home.get(id);
        if (k === undefined || tick - contact.last >= memory) {
          spot.delete(id);
          continue;
        }
        // One exact target suffices. For an approximate horde location
        // require at least two distinct combat ticks from each fighter.
        if (key >= 0 && key < cells && tick - contact.previous >= memory) continue;
        if (first === undefined) first = k;
        else join(first, k);
        if (++count === 2) shared.push(k);
      }
      if (!spot.size) this.contacts.delete(key);
    }

    // Compare neighboring occupied cells, never all pairs of players. A
    // wider exit radius prevents repeated splits near the eight-tile edge.
    for (const k of [...buckets.keys()].sort((a, b) => a - b)) {
      const a = buckets.get(k)!;
      for (let dy = -3; dy <= 0; dy++) {
        for (let dx = -4; dx <= (dy ? 4 : -1); dx++) {
          const col = (k % width) + dx;
          if (col < 0 || col >= width) continue;
          const other = k + dx + dy * width;
          const b = buckets.get(other);
          if (!b) continue;
          const radius = (a.prior && a.prior === b.prior ? 12 : 8) * S;
          const x = a.x / a.members.length - b.x / b.members.length;
          const y = a.y / a.members.length - b.y / b.members.length;
          if (x * x + y * y <= radius * radius) join(k, other, true);
        }
      }
    }
    const groups = new Map<number, Fight>();
    for (const [k, b] of buckets) {
      const key = root(k);
      let g = groups.get(key);
      if (!g) {
        g = { id: 0, members: [], areas: [], x: 0, y: 0, shared: 0, from: [] };
        groups.set(key, g);
      }
      g.members.push(...b.members);
      g.x += b.x;
      g.y += b.y;
    }
    for (const k of shared) groups.get(root(k))!.shared++;
    for (const [area, k] of addresses) groups.get(root(k))!.areas.push(area);
    // Give each previous ID to only one successor. Largest overlaps win,
    // with an explicit tie break independent of the order of joining.
    const fights = [...groups.values()];
    const overlap: { group: Fight; old: number; size: number }[] = [];
    for (const group of fights) {
      group.members.sort((a, b) => a - b);
      group.areas.sort((a, b) => a - b);
      group.x = Math.floor(group.x / (group.members.length * S));
      group.y = Math.floor(group.y / (group.members.length * S));
      const sizes = new Map<number, number>();
      for (const id of group.members) {
        const old = this.previous.get(id);
        if (old) sizes.set(old, (sizes.get(old) ?? 0) + 1);
      }
      group.from = [...sizes.keys()].sort((a, b) => a - b);
      for (const [old, size] of sizes) overlap.push({ group, old, size });
    }
    overlap.sort((a, b) => b.size - a.size || a.old - b.old || a.group.members[0] - b.group.members[0]);
    const used = new Set<number>();
    for (const { group, old } of overlap) {
      if (group.id || used.has(old)) continue;
      used.add(old);
      group.id = old;
    }
    this.previous.clear();
    fights.sort((a, b) => b.members.length - a.members.length || a.members[0] - b.members[0]);
    for (const group of fights) {
      if (!group.id) group.id = this.nextId++;
      for (const id of group.members) this.previous.set(id, group.id);
    }
    return fights;
  }
}
