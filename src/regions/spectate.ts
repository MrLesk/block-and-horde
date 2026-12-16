import { HZ } from "../game.ts";
import type { Directory } from "./layout.ts";
import { PAGES } from "./scene.ts";

// Each player's view peer stays the same when they cross an area boundary.
// Only peers with downed viewers subscribe. They need a list of living IDs,
// then page changes for the players they actually follow. Poses come through
// the normal camera feed. Guests only receive the chosen target and whether
// there is anyone else to watch.
export const DOWN = PAGES;
export const SPECTATE_TICKS = 4 * HZ;
export type Rescue = { id: number; x: number; y: number };

// Only a change of state is sent between view peers. A downed player
// cannot move. Each camera receives at most one marker, never the list.
export function nearestRescue(points: Iterable<Rescue>, x: number, y: number) {
  let nearest: Rescue | undefined,
    best = Infinity;
  for (const p of points) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < best || (d === best && nearest && p.id < nearest.id)) {
      best = d;
      nearest = p;
    }
  }
  return nearest;
}

export type Tracking = {
  observe: (peer: number, targets?: number[]) => void;
  report: (peer: number, changes: Map<number, number>) => void;
};

// Keep the order stable as people join, leave, die or revive. If the current
// target drops out, continue in the same direction from their old place.
export function chooseTarget(ids: readonly number[], current = 0, direction = 0) {
  if (!ids.length) return 0;
  if (!direction && ids.includes(current)) return current;
  if (direction < 0) {
    for (let i = ids.length - 1; i >= 0; i--) if (ids[i] < current) return ids[i];
    return ids[ids.length - 1];
  }
  return ids.find((id) => id > current) ?? ids[0];
}

export class Living {
  private readonly directory: Directory;
  private readonly own: number;
  private readonly cb: Tracking;
  private readonly subscribers = new Map<number, Set<number>>();
  private readonly positions = new Map<number, number>();
  private readonly reports = new Map<number, Map<number, number>>();
  private subscriptions = new Map<number, number[]>();
  private watching?: Set<number>;
  private ordered?: number[];
  constructor(d: Directory, own: number, cb: Tracking) {
    this.directory = d;
    this.own = own;
    this.cb = cb;
  }
  get ids() {
    return (this.ordered ??= [...this.positions.keys()].sort((a, b) => a - b));
  }
  page(id: number) {
    return this.positions.get(id);
  }
  private update(id: number, page: number) {
    const before = this.positions.get(id) ?? DOWN;
    if (page === before) return false;
    if (page === DOWN || before === DOWN) this.ordered = undefined;
    if (page === DOWN) this.positions.delete(id);
    else this.positions.set(id, page);
    return true;
  }
  // Only the peer serving a fighter can report their location.
  receive(from: number, id: number, page: number) {
    if (!this.subscriptions.has(from) || this.directory.seats.get(id) !== from || page > DOWN) return false;
    return this.update(id, page);
  }
  leave(id: number) {
    return this.update(id, DOWN);
  }
  local(id: number, page: number) {
    const before = this.page(id);
    if (!this.update(id, page)) return false;
    for (const [peer, targets] of this.subscribers) {
      if (before !== undefined && page !== DOWN && !targets.has(id)) continue;
      let out = this.reports.get(peer);
      if (!out) this.reports.set(peer, (out = new Map()));
      out.set(id, page);
    }
    return true;
  }
  observe(peer: number, targets?: number[]) {
    if (!targets) {
      this.subscribers.delete(peer);
      this.reports.delete(peer);
      return;
    }
    const before = this.subscribers.get(peer);
    const next = new Set(targets.filter((id) => this.directory.seats.get(id) === this.own));
    this.subscribers.set(peer, next);
    const fresh = new Map<number, number>();
    if (!before) {
      // Include unavailable seats to clear any report still in flight
      // from an earlier subscription when two deaths are close together.
      for (const [id, via] of this.directory.seats)
        if (via === this.own) fresh.set(id, this.page(id) ?? DOWN);
    } else {
      for (const id of next) if (!before.has(id)) fresh.set(id, this.page(id) ?? DOWN);
    }
    if (fresh.size) this.cb.report(peer, fresh);
  }
  // Coalesce all viewers at this peer into one subscription per source.
  flush(watching?: Set<number>) {
    for (const [peer, changes] of this.reports) this.cb.report(peer, changes);
    this.reports.clear();
    if (!watching && !this.watching) return;
    if (watching && this.watching?.size === watching.size) {
      let same = true;
      for (const id of watching) if (!this.watching.has(id)) same = false;
      if (same) return;
    }
    this.watching = watching;
    const prior = this.subscriptions;
    const next = (this.subscriptions = new Map<number, number[]>());
    if (watching) {
      this.directory.layout.workers.forEach((_, i) => {
        if (i !== this.own) next.set(i, []);
      });
      for (const id of watching) next.get(this.directory.seats.get(id)!)?.push(id);
      for (const [peer, ids] of next) {
        const old = prior.get(peer);
        if (old?.length === ids.length && old.every((id, i) => id === ids[i])) continue;
        this.cb.observe(peer, ids);
      }
    } else {
      for (const peer of prior.keys()) this.cb.observe(peer);
      for (const id of this.positions.keys()) if (this.directory.seats.get(id) !== this.own) this.leave(id);
    }
  }
}
