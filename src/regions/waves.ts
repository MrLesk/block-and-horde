import { openingPack, wavePace } from "../wave-budget.ts";
import { COLOSSUS, zombieKind } from "../infected.ts";
import { ACTIVE_LIMIT, terrain, waveBudget, type Player, type World } from "../game.ts";
import { mix } from "../areas.ts";
import { entrances, SAFE_DISTANCE, spawnChoices } from "../spawn.ts";
import type { Directory } from "./layout.ts";
import {
  distribute,
  rowCount,
  score,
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
    if (final && p && p.kills === c.kills) return;
    if (
      p &&
      !force &&
      p.kills === c.kills &&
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
  }
  private grant(total: number, wave: number, peak: number, fresh: boolean) {
    const b = this.post.data.ledger!;
    if (fresh) b.ordinal = 0;
    b.goal += total;
    const shares = distribute(total, this.d.edgeCounts);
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
    if (!w.wave || w.intermission) {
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
      if (b.wave !== w.wave + 1 || (w.wave && !w.intermission && !m.announced))
        throw Error("Overlapping waves");
      w.intermission = w.spawned = w.spawning = 0;
      w.wave = b.wave;
      m.ids = [];
      m.clearance = m.blocked = 0;
      m.cap = distribute(ACTIVE_LIMIT, this.d.edgeCounts)[this.post.area];
      m.opening = Math.min(
        b.count,
        Math.ceil((openingPack(w.wave, b.peak) * b.count) / waveBudget(w.wave, b.peak)),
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
    if (!w.wave || w.intermission) {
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
      !m.out.some((e) => e.op.k === "rocket" || e.op.k === "blast" || e.op.k === "crash")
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
      // One ordered message both rewards the old wave and opens the next.
      // No region can see a cleared wave without its new spawn tickets.
      this.grant(waveBudget(w.wave + 1, n), w.wave + 1, n, true);
    }
  }
  ready(area: number, revision: number) {
    const b = this.post.data.ledger!;
    if (revision === b.revision && !b.ready.includes(area)) b.ready.push(area);
  }
}

// Above this size the arena is crowded enough to need smaller bursts.
const DENSE_TEAM = 160;

// Only the outside of the map admits new zombies. Transferred tickets
// keep their global IDs and ordinals, even when a region has no free edge.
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
  const { batch: packSize, interval } = wavePace(w.wave);
  // Large groups spend their share in smaller, more frequent batches.
  // This also spreads pathfinding and visual changes over more steps.
  const crowded = w.peak >= DENSE_TEAM;
  const cadence = crowded ? 3 : interval;
  w.countdown = cadence;
  const areas = d.layout.regions.length;
  // A sparse perimeter can hold most of the vacant slots. Scale its
  // rate by its share of the capacity. The global active cap stays exact.
  const share = (w.peak * packSize * cadence) / interval;
  const rate = Math.max(
    Math.ceil((share * d.edgeCounts[post.area]) / entrances.single.length),
    Math.ceil(m.cap * Math.min(1, (share * (crowded ? 2 : 1)) / ACTIVE_LIMIT)),
  );
  const preferred = crowded
    ? Math.max(3, SAFE_DISTANCE - Math.round(Math.log2(w.peak / DENSE_TEAM) * 2.5))
    : SAFE_DISTANCE;
  const batch = Math.min(w.spawning, m.opening || rate, m.cap);
  m.opening = 0;
  // Advertise open entrances even when no ticket is available here.
  const choices = spawnChoices(
    d.entrances[post.area],
    targets,
    w.peak,
    (i) => !crowd[i] && !terrain[i] && !blocked[i] && m.holds[i] === undefined,
    random,
  );
  m.clearance = choices.clearance;
  // Prefer the safest reporting area and spread ties across its actual
  // tile capacity. A stale hint can waste a hop but never a ticket.
  const destination = (test: (bits: number) => boolean) => {
    let winner = -1,
      best = -1,
      weight = 0;
    const seed = mix((m.ids[0]?.[0] ?? 0) ^ w.tick ^ Math.imul(post.area, 0x45d9f3b));
    for (let i = 0; i < space.length; i++) {
      const rank = Math.min(preferred, space[i] & 15);
      if (i === post.area || !d.edgeCounts[i] || rank < best || !test(space[i])) continue;
      if (rank > best) {
        weight = 0;
        best = rank;
      }
      const n = d.edgeCounts[i];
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
        const slots = Math.min(m.cap, Math.max(rate, Math.ceil(share / areas)));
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
    const ticket = m.ids[0],
      hops = ticket[3];
    let kind = zombieKind(w.wave, ticket[1]);
    let i = kind === COLOSSUS ? choices.giant(preferred) : -1;
    if (i < 0) {
      // Give a giant a chance on every other edge before falling back to a Brute.
      if (kind === COLOSSUS && hops < areas - 1) {
        let next = (post.area + 1) % areas;
        while (next !== post.area && !d.edgeCounts[next]) next = (next + 1) % areas;
        if (next !== post.area) {
          redirect(next, true);
          break;
        }
      }
      if (m.clearance < preferred) {
        const to = destination((s) => (s & 15) > m.clearance);
        if (to >= 0 && (!m.clearance || hops < Math.min(3, areas - 1))) {
          redirect(to);
          break;
        }
        // A full perimeter is temporary. Keep the ticket here until an
        // entrance opens, and allow time for distant hints before spawning close.
        if (!m.clearance || (!space.some((v) => v & 15) && ++m.blocked < 2)) break;
      }
      if (kind === COLOSSUS) kind = 2;
      i = choices.single();
      m.clearance = choices.clearance;
    }
    place(i, ticket[0]++, ticket[1]++, kind);
    w.spawned++;
    m.cap--;
    if (!--ticket[2]) m.ids.shift();
    m.blocked = 0;
  }
}
