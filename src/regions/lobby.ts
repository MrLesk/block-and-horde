import { Game, HZ } from "../game.ts";
import type { Room } from "../room.ts";

type Probe = { token: number; at: number; done: boolean; success: number; cost: number };
const REFRESH = 8_000;
const LIMIT = 90;
// Avoid moving a running area for a fluctuation smaller than one step.
// Admission still uses the stricter threshold and two successful probes.
export const overBudget = (ms: number, active: boolean) => ms > LIMIT + (active ? 1000 / HZ : 0);

// Check the same kinds of work as the game, including a real horde step.
// Do this only while waiting for a large room to start. No user agent,
// device spec, screen size or hardware identifier leaves the browser.
export function capacitySample() {
  if (document.hidden) return -1;
  const start = performance.now();
  const g = new Game([1, 2, 3, 4, 5, 6, 7, 8], 456);
  g.w.wave = 4;
  g.startWave();
  for (let i = 0; i < 2; i++) g.step({});
  return Math.min(1_000_000, Math.ceil((performance.now() - start) * 100));
}

// A brief trial is enough to start directly in regions. If a room starts
// too quickly, the live measurements use the regular warm-up path instead.
export class LobbyPool {
  private results = new Map<number, Probe>();
  private serial = 0;
  available(r: Room, id: number, active = false) {
    const link = r.peers.get(id);
    return (
      link?.online &&
      !link.closing &&
      !link.viaTurn &&
      r.paths.has(id) &&
      !r.unready.has(id) &&
      !r.branches.parent.has(id) &&
      r.pathFor(id) !== "relayed" &&
      !overBudget(link.ms ?? 0, active)
    );
  }
  clear() {
    this.results.clear();
  }
  forget(id: number) {
    this.results.delete(id);
  }
  poll(r: Room, now: number, send: (id: number, token: number) => void, onlyMissing = false) {
    for (const id of this.results.keys()) if (!this.available(r, id)) this.forget(id);
    for (const id of r.peers.keys()) {
      if (!this.available(r, id) || (onlyMissing && r.peers.get(id)?.ms !== undefined)) continue;
      const p = this.results.get(id);
      if (p && now - p.at < (p.success >= 2 && p.done ? REFRESH : 850)) continue;
      const token = ++this.serial;
      this.results.set(id, {
        token,
        at: now,
        success: p?.done && now - p.at < REFRESH * 2 ? p.success : 0,
        done: false,
        cost: p?.cost ?? 0,
      });
      send(id, token);
    }
  }
  record(id: number, token: number, ms100: number, now: number) {
    const p = this.results.get(id);
    if (!p || p.token !== token || p.done) return;
    p.done = true;
    const cost = ms100 / 100,
      elapsed = now - p.at;
    if (!Number.isSafeInteger(ms100) || ms100 < 0 || cost >= 16 || elapsed < 0 || elapsed - cost > LIMIT) {
      p.success = 0;
      return;
    }
    const sample = Math.max(0, elapsed - cost) + 4 * cost;
    p.cost = p.success ? (sample + p.cost) / 2 : sample;
    p.success = Math.min(p.success + 1, 2);
  }
  cost(id: number, now: number) {
    const p = this.results.get(id);
    return p && p.success >= 2 && now - p.at >= 0 && now - p.at < (p.done ? REFRESH * 2 : LIMIT)
      ? p.cost
      : undefined;
  }
  candidates(r: Room, now: number) {
    return [...this.results]
      .filter(([id]) => this.available(r, id) && this.cost(id, now) !== undefined)
      .sort(([i, a], [j, b]) => a.cost - b.cost || i - j)
      .map(([id]) => id);
  }
}
