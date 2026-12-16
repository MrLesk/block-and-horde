import { canFitGiant, COLOSSUS, zombieKind } from "../infected.ts";
import {
  ACTIVE_LIMIT,
  BREAK_TICKS,
  CLEAR_PLANKS,
  COLS,
  KILLS_PER_PLANK,
  ROWS,
  grid,
  terrain,
  waveBudget,
  plankLimit,
  type Player,
  type World,
} from "../game.ts";
import { mix } from "../areas.ts";
import { size, type Directory } from "./layout.ts";
import {
  distribute,
  quota,
  rowCount,
  score,
  tile,
  SLOTS,
  TICKETS,
  type Action,
  type LocalCount,
  type Mail,
} from "./state.ts";

export type Budget = Extract<Action, { k: "budget" }>;

// Region zero holds a replicated row of counters for the team. Its input
// is a small changed count per active region, never the individual kills,
// movements or projectiles. Each browser spends independent spawn tickets.
export class Waves {
  private w: World;
  private post: Mail;
  private d: Directory;
  private last?: LocalCount;
  private previous = 0;
  private skip = false;
  constructor(w: World, mail: Mail, d: Directory) {
    this.w = w;
    this.post = mail;
    this.d = d;
  }
  private get n() {
    return this.d.layout.regions.length;
  }
  private everyone(op: Action) {
    for (let i = 0; i < this.n; i++) this.post.post(i, op);
  }
  early() {
    this.skip = true;
  }
  report(force = false, final = false) {
    const { w } = this;
    if (!force && w.tick - this.previous < 6) return;
    const c = rowCount(w, this.post.data),
      p = this.last;
    this.previous = w.tick;
    if (final && p && p.kills === c.kills && p.spent === c.spent) return;
    if (
      p &&
      !force &&
      p.kills === c.kills &&
      p.spent === c.spent &&
      p.down === c.down &&
      p.users === c.users &&
      !!p.busy === !!c.busy &&
      p.space === c.space &&
      (p.focus === c.focus || w.tick % 30 >= 6)
    )
      return;
    this.last = c;
    this.post.post(0, { k: "count", report: c });
  }
  counted(area: number, c: LocalCount) {
    const m = this.post.data,
      b = m.ledger!;
    const prior = b.counts[area];
    if (!prior || c.kills < prior.kills) throw Error("Non-monotonic kill count");
    b.counts[area] = c;
    if (c.users !== prior.users || c.down !== prior.down) this.cancelCheck();
    if (c.kills === prior.kills) return;
    const s = score(this.w, m, this.d.seats.size);
    const earned = Math.floor(s.kills / KILLS_PER_PLANK) - Math.floor(b.credited / KILLS_PER_PLANK);
    b.credited = s.kills;
    const coins = Math.max(0, Math.min(earned, plankLimit(this.w) - s.wood));
    if (coins > 0) {
      b.planks += coins;
      this.post.post(area, { k: "income", n: coins });
    }
  }
  private grant(total: number, wave: number, peak: number, fresh: boolean) {
    const b = this.post.data.ledger!;
    if (fresh) b.ordinal = 0;
    b.goal += total;
    const shares = quota(
      this.d,
      total,
      b.counts.map((c) => c.users),
    );
    for (let i = 0; i < this.n; i++) {
      const count = shares[i];
      this.post.post(i, { k: "budget", wave, peak, next: b.nextId, count, ordinal: b.ordinal, fresh });
      b.nextId += count;
      b.ordinal += count;
    }
  }
  cancelCheck() {
    const b = this.post.data.ledger;
    if (b && b.check > 0) {
      b.check = -b.check;
      b.waiting = [];
    }
  }
  check(check: number, count: number) {
    const { w, post } = this;
    // Counts arrive at different times. Confirm the roster and settle
    // pending arrivals before a result can end the whole match.
    this.report(true);
    const down =
      count === this.d.seats.size &&
      w.players.every((p) => !p.health) &&
      !post.data.out.some((e) => e.op.k === "arrive" || e.op.k === "spawn");
    post.post(0, { k: "checked", check, down });
  }
  checked(area: number, check: number, down: boolean) {
    const b = this.post.data.ledger!;
    if (check !== b.check || !b.waiting.includes(area)) return;
    if (!down) this.cancelCheck();
    else b.waiting = b.waiting.filter((a) => a !== area);
  }
  admit() {
    this.cancelCheck();
    const { w } = this;
    const n = this.d.seats.size;
    if (!this.post.data.ledger || n <= w.peak || w.over) return;
    if (w.intermission) {
      this.grant(0, w.wave, n, false);
      return;
    }
    const before = waveBudget(w.wave, w.peak),
      extra = waveBudget(w.wave, n) - before;
    const unspent = score(w, this.post.data, n).left;
    this.invalidate();
    this.grant(Math.max(4, Math.ceil((unspent * extra) / before)), w.wave, n, false);
  }
  invalidate() {
    const m = this.post.data;
    if (m.ledger) {
      m.ledger.revision++;
      m.ledger.ready = [];
    }
    m.drain = m.announced = 0;
  }
  budget(b: Budget) {
    const w = this.w,
      m = this.post.data;
    if (b.fresh) {
      if (b.wave !== w.wave + 1 || !w.intermission) throw Error("Overlapping waves");
      w.intermission = w.spawned = w.spawning = 0;
      w.wave = b.wave;
      m.ids = [];
      m.clearance = m.blocked = 0;
      m.cap = distribute(ACTIVE_LIMIT, this.d.layout.regions.map(size))[this.post.area];
      m.opening = Math.min(
        b.count,
        Math.ceil(
          (Math.min(ACTIVE_LIMIT, (16 + Math.min(68, w.wave * 4)) * b.peak) * b.count) /
            waveBudget(w.wave, b.peak),
        ),
      );
    } else if (b.wave !== w.wave) throw Error("Wrong wave ticket");
    w.peak = b.peak;
    m.drain = m.announced = 0;
    if (b.count > 0) {
      m.ids.push([b.next, b.ordinal, b.count, 0]);
      w.spawning += b.count;
      w.countdown = 0;
    }
  }
  tick() {
    const w = this.w,
      m = this.post.data,
      b = m.ledger,
      n = this.d.seats.size;
    if (w.over) return;
    if (w.intermission) {
      if (w.intermission > 1) w.intermission--;
      else if (b) this.skip = true;
      if (this.skip && b && n) {
        this.invalidate();
        this.grant(waveBudget(w.wave + 1, n), w.wave + 1, n, true);
      }
      this.skip = false;
      return;
    }
    if (
      m.drain &&
      !m.announced &&
      !w.zombies.length &&
      !w.spawning &&
      !w.rockets.length &&
      !w.grenades.length &&
      !w.walls.some((b) => b.fuse) &&
      !m.out.some((e) => e.op.k === "rocket" || e.op.k === "blast")
    ) {
      m.announced = m.drain;
      this.post.post(0, { k: "ready", revision: m.drain });
    }
    if (!b || !n) return;
    const down = b.counts.reduce((sum, c) => sum + c.down, 0);
    if (down === n && b.counts.reduce((sum, c) => sum + c.users, 0) === n) {
      if (b.check <= 0) {
        b.check = 1 - b.check;
        b.waiting = b.counts.map((_, a) => a);
        this.everyone({ k: "check", check: b.check, count: n });
      } else if (!b.waiting.length) this.everyone({ k: "end" });
      return;
    }
    this.cancelCheck();
    if (score(w, m, n).left > 0) return;
    if (!m.drain) {
      b.ready = [];
      this.everyone({ k: "drain", revision: ++b.revision });
    } else if (b.ready.length === this.n) {
      const coins = Math.max(0, Math.min(CLEAR_PLANKS, plankLimit(w) - score(w, m, n).wood));
      b.planks += coins;
      if (coins)
        this.post.post(
          Math.max(
            0,
            b.counts.findIndex((c) => c.users),
          ),
          { k: "income", n: coins },
        );
      this.everyone({ k: "clear", wave: w.wave });
    }
  }
  ready(area: number, revision: number) {
    const b = this.post.data.ledger!;
    if (revision === b.revision && !b.ready.includes(area)) b.ready.push(area);
  }
  clear(wave: number) {
    if (this.w.wave !== wave || this.w.intermission) return false;
    this.w.intermission = BREAK_TICKS;
    this.post.data.announced = this.post.data.drain = 0;
    return true;
  }
}

// Above this size the arena is crowded enough to need smaller bursts.
const DENSE_TEAM = 160;

// Fill the safest cells close to a fight first. Tiny or completely occupied
// regions pass unused tickets on. A transfer keeps the same id and variant.
export function spawn(
  w: World,
  post: Mail,
  d: Directory,
  targets: Player[],
  crowd: Int32Array,
  blocked: unknown[],
  space: number[],
  random: (n: number) => number,
  place: (cell: number, id: number, ordinal: number, kind: number) => void,
) {
  const m = post.data;
  if (--w.countdown > 0) return;
  const extra = Math.floor(w.wave / 5);
  const interval = Math.max(3, 10 - w.wave + 2 * extra);
  // Large groups spend their share in smaller, more frequent batches.
  // This also spreads pathfinding and visual changes over more steps.
  const crowded = w.peak >= DENSE_TEAM;
  const cadence = crowded ? 3 : interval;
  w.countdown = cadence;
  const areas = d.layout.regions.length;
  // A sparse perimeter can hold most of the vacant slots. Scale its
  // rate by its share of the capacity. The global active cap stays exact.
  const share = (w.peak * (1 + extra) * cadence) / interval;
  const rate = Math.max(
    Math.ceil(share / areas),
    Math.ceil(m.cap * Math.min(1, (share * (crowded ? 2 : 1)) / ACTIVE_LIMIT)),
  );
  const preferred = crowded ? Math.max(3, 10 - Math.round(Math.log2(w.peak / DENSE_TEAM) * 2.5)) : 10;
  const batch = Math.min(w.spawning, m.opening || rate, m.cap);
  m.opening = 0;
  const r = d.layout.regions[post.area];
  const choices: number[][] = [];
  const dist = new Uint8Array((r.right - r.left) * (r.bottom - r.top)).fill(64);
  const width = r.right - r.left;
  for (const p of targets)
    if (p.health) {
      const px = grid(p.x),
        py = grid(p.y);
      for (let y = r.top; y < r.bottom; y++) {
        const dy = Math.abs(y - py);
        if (dy > 20) continue;
        for (let x = Math.max(r.left, px - 20); x < Math.min(r.right, px + 21); x++) {
          const i = x - r.left + (y - r.top) * width;
          dist[i] = Math.min(dist[i], Math.max(dy, Math.abs(x - px)));
        }
      }
    }
  for (let y = r.top; y < r.bottom; y++)
    for (let x = r.left; x < r.right; x++) {
      const i = tile(x, y);
      if (
        x <= 0 ||
        x >= COLS - 1 ||
        y <= 0 ||
        y >= ROWS - 1 ||
        crowd[i] ||
        terrain[i] ||
        blocked[i] ||
        m.locks[i] ||
        m.holds[i] !== undefined
      )
        continue;
      const near = dist[x - r.left + (y - r.top) * width];
      if (!near) continue;
      const priority = near < 10 ? near : near < 12 ? 40 : near <= 19 ? 64 : 32;
      (choices[priority] ??= []).push(i);
    }
  // The cut lines are even, so the four cells stay under one owner.
  function giantSpot() {
    const free = (i: number) =>
      d.tiles[i] === post.area &&
      !crowd[i] &&
      !terrain[i] &&
      !blocked[i] &&
      !m.locks[i] &&
      m.holds[i] === undefined &&
      dist[(i % COLS) - r.left + (Math.floor(i / COLS) - r.top) * width] >= preferred;
    for (let n = choices.length - 1; n >= preferred; n--) {
      const options = choices[n];
      if (!options?.length) continue;
      const start = random(options.length);
      for (let k = 0; k < options.length; k++) {
        const cell = options[(start + k) % options.length];
        if (canFitGiant(cell, free)) return cell;
      }
    }
    return -1;
  }
  // Sample a live hint even when no ticket is available here. Otherwise
  // a region with all the spare slots could go undiscovered indefinitely.
  function available() {
    while (choices.length && !choices[choices.length - 1]?.length) choices.pop();
    return Math.max(0, Math.min(10, choices.length - 1));
  }
  m.clearance = available();
  // Prefer the safest reporting area and spread ties across its actual
  // tile capacity. A stale hint can waste a hop but never a ticket.
  const destination = (test: (bits: number) => boolean) => {
    let winner = -1,
      best = -1,
      weight = 0;
    const seed = mix((m.ids[0]?.[0] ?? 0) ^ w.tick ^ Math.imul(post.area, 0x45d9f3b));
    for (let i = 0; i < space.length; i++) {
      const rank = Math.min(preferred, space[i] & 15);
      if (i === post.area || rank < best || !test(space[i])) continue;
      if (rank > best) {
        weight = 0;
        best = rank;
      }
      const n = size(d.layout.regions[i]);
      weight += n;
      if (mix(seed ^ Math.imul(i + 1, 0x9e3779b1)) % weight < n) winner = i;
    }
    return winner;
  };
  function redirect(to: number, single = false) {
    const ticket = m.ids[0];
    const [next, ordinal, total, hops] = ticket;
    // Leave the rest in place. Sending every ID when the last active
    // slot filled caused the whole wave to circulate around the ring.
    const count = single ? 1 : Math.min(total, Math.max(1, Math.min(m.cap || rate, rate * 2)));
    const slots = Math.min(m.cap, count);
    m.cap -= slots;
    if (count === total) m.ids.shift();
    else {
      ticket[0] += count;
      ticket[1] += count;
      ticket[2] -= count;
    }
    post.post(to, { k: "rehome", next, ordinal, count, wave: w.wave, hops: hops + 1, slots });
    w.spawning -= count;
    m.blocked = 0;
  }
  if (!w.spawning) {
    // Donate an idle slot only where another browser has work. This is
    // also the way out if walls have filled every tile in its old home.
    if (m.cap && (!m.clearance || m.cap > rate)) {
      const to = destination((s) => !!(s & TICKETS) && !(s & SLOTS));
      if (to >= 0) {
        const slots = Math.min(m.cap, rate);
        m.cap -= slots;
        post.post(to, { k: "rehome", next: 0, ordinal: 0, count: 0, wave: w.wave, hops: 0, slots });
      }
    }
    return;
  }
  if (!batch) {
    // Most full areas will free a slot on their next local kill.
    const to = destination((s) => !!(s & SLOTS) && !(s & TICKETS) && (s & 15) > 0);
    if (to >= 0) redirect(to);
    return;
  }
  for (let n = 0; n < batch; n++) {
    m.clearance = available();
    const hops = m.ids[0][3];
    if (m.clearance < preferred) {
      const to = destination((s) => (s & 15) > m.clearance && (!crowded || !(s & SLOTS)));
      if ((!m.clearance || hops < Math.min(3, areas - 1)) && to >= 0) {
        redirect(to);
        break;
      }
      // With no recent hints, try another area before relaxing the
      // distance. Always choose the farthest open tile on a full map.
      if (!m.clearance || (!space.some((v) => v & 15) && hops < Math.min(3, areas - 1))) {
        if (++m.blocked >= 2 || hops) redirect((post.area + 1) % areas);
        break;
      }
    }
    const ticket = m.ids[0];
    let kind = zombieKind(w.wave, ticket[1]);
    let i = kind === COLOSSUS ? giantSpot() : -1;
    if (i < 0) {
      // Give a giant its own chance in the next area before spending
      // its ticket as a Brute if the entire map is packed.
      if (kind === COLOSSUS) {
        if (hops < areas - 1) {
          redirect((post.area + 1) % areas, true);
          break;
        }
        kind = 2;
      }
      const options = choices[choices.length - 1];
      const k = random(options.length);
      i = options[k];
      options[k] = options[options.length - 1];
      options.pop();
      if (crowd[i]) {
        n--;
        continue;
      }
    }
    place(i, ticket[0]++, ticket[1]++, kind);
    w.spawned++;
    m.cap--;
    if (!--ticket[2]) m.ids.shift();
    m.blocked = 0;
  }
}
