import type { Room } from "../room.ts";
import type { Directory } from "./layout.ts";
import { capacitySample, LobbyPool, overBudget } from "./lobby.ts";

export type Capacity = { ok: boolean; step: number; tick: number; slow?: number };
type Sampled = {
  at: number;
  ok: number;
  cost: number;
  tick: number;
  changed: number;
  bad: number;
  delayedAt?: number;
  slow?: number;
  since?: number;
  lagReports?: number;
};
const finite = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;

// Check spectators against the same trial they saw in the lobby. They
// have no simulation step of their own to measure. A real area uses the
// time it actually spends on simulation and assembling its camera feeds.
export class Workload {
  private tested = -Infinity;
  private trial = 0;
  private cost = 0;
  private camera = 0;
  private stalled = 0;
  private last = 0;
  private probe: () => number;
  constructor(probe = capacitySample) {
    this.probe = probe;
  }
  step(ms: number) {
    this.cost = 0.9 * this.cost + 0.1 * ms;
  }
  draw(ms: number) {
    this.camera = 0.9 * this.camera + 0.1 * ms;
  }
  wake(now: number) {
    if (this.last && now - this.last > 170) this.stalled++;
    this.last = now;
  }
  reset() {
    this.cost = this.camera = this.stalled = this.last = 0;
    this.tested = -Infinity;
  }
  measure(
    simulating: boolean,
    visible: boolean,
    writable: boolean,
    now: number,
    worker?: { stepMs: number; drawMs: number },
  ) {
    if (!simulating && visible && writable && now - this.tested >= 8000) {
      this.trial = this.probe();
      this.tested = now;
    }
    const cost = simulating ? (worker?.stepMs ?? this.cost) : this.trial / 100;
    const step = Math.ceil((Math.max(0, cost) + (worker?.drawMs ?? this.camera)) * 100);
    const ok = visible && writable && cost >= 0 && step < 1600 && this.stalled < 5;
    this.stalled = 0;
    return { ok, step };
  }
}

// Only volunteers with two recent healthy measurements and a direct,
// low-latency room path can own an area. Keep a poor device in the match
// and wait for recovery before considering it for another assignment.
export class Candidates {
  readonly lobby = new LobbyPool();
  private loads = new Map<number, Sampled>();
  private blocked = new Map<number, number>();
  private r: Room;
  private workers = new Set<number>();
  constructor(room: Room) {
    this.r = room;
  }
  private available(id: number, now: number) {
    return (
      id !== this.r.id &&
      this.lobby.available(this.r, id, this.workers.has(id)) &&
      !this.r.reconnecting(id) &&
      (this.blocked.get(id) ?? 0) <= now
    );
  }
  eligible(ids: number[], now: number) {
    return ids.filter((id) => this.available(id, now));
  }
  seed(ids: number[], tick: number, now: number) {
    for (const [cost, id] of ids.entries())
      this.loads.set(id, { ok: 2, bad: 0, at: now, changed: now, tick, cost });
  }
  start(d: Directory, now: number) {
    this.workers = new Set(d.layout.workers);
    for (const [id, load] of this.loads) {
      // A slow connection attempt can last longer than the health
      // interval. Fresh lock acknowledgements prove the peers responded.
      if (d.layout.workers.includes(id)) load.at = now;
      load.changed = now;
      load.bad = 0;
      load.slow = load.since = load.lagReports = undefined;
    }
  }
  resume(now: number) {
    for (const m of this.loads.values()) m.changed = now;
  }
  observe(d: Directory, id: number, s: Capacity, now: number, paused = false, incumbent = false) {
    const link = this.r.peers.get(id);
    if (!link?.online || !s || !finite(s.step) || !finite(s.tick)) return;
    const area = d.layout.workers.indexOf(id);
    const slow =
      !paused &&
      area >= 0 &&
      area < d.layout.regions.length &&
      finite(s.slow) &&
      d.backups(area).includes(s.slow)
        ? d.layout.workers[s.slow]
        : undefined;
    const prev = this.loads.get(id);
    // Browsers that omit RTT from getStats must pass two timed probes.
    const ms = link.ms ?? this.lobby.cost(id, now);
    const active = this.workers.has(id);
    const ok = s.ok === true && s.step < 1600 && this.lobby.available(this.r, id, active) && ms !== undefined;
    // The room rotates getStats across up to 100 direct connections.
    // A cached high RTT is only one observation, even if several new
    // CPU samples arrive before the next network reading. Recheck it.
    const delayedAt =
      active && s.ok && link.ms !== undefined && overBudget(link.ms, true) ? link.measuredAt : undefined;
    if (active && link.ms !== undefined && overBudget(link.ms, false)) void this.r.measure(id, link);
    const repeated = delayedAt !== undefined && prev?.delayedAt === delayedAt;
    const cost = (ms ?? 999) + s.step / 25;
    const ongoing = slow !== undefined && prev?.slow === slow && now - prev.at < 3500;
    this.loads.set(id, {
      at: now,
      tick: s.tick,
      cost,
      ok: ok ? Math.min(3, (prev?.ok ?? Number(incumbent)) + 1) : 0,
      delayedAt,
      bad: ok || paused ? 0 : (prev?.bad ?? 0) + Number(!repeated),
      changed: !prev || prev.tick !== s.tick || paused ? now : prev.changed,
      slow,
      since: slow === undefined ? undefined : ongoing ? prev.since : now,
      lagReports: !slow ? 0 : ongoing ? (prev.lagReports ?? 0) + 1 : 1,
    });
  }
  qualified(now: number) {
    return [...this.loads]
      .filter(([id, m]) => m.ok >= 2 && now - m.at < 9000 && this.available(id, now))
      .sort((a, b) => a[1].cost - b[1].cost || a[0] - b[0])
      .map(([id]) => id);
  }
  deferAssignment(id: number, now: number) {
    this.blocked.set(id, now + 30000);
  }
  trouble(d: Directory, now: number) {
    for (const [index, id] of d.layout.workers.entries()) {
      const m = this.loads.get(id);
      if (!m) continue;
      // A late renewal might describe one burst of work at start-up.
      // Measure lag across three reports, never by aging a cached sample.
      const slow =
        m.slow &&
        (m.lagReports ?? 0) >= 3 &&
        m.since !== undefined &&
        m.at - m.since > 3400 &&
        now - m.at < 3500
          ? m.slow
          : undefined;
      const stopped = now - m.at > 7500 || (index < d.layout.regions.length && now - m.changed > 7500);
      if (slow || stopped || m.bad >= 3) {
        this.deferAssignment(slow ?? id, now);
        return slow
          ? "slow backup"
          : stopped
            ? "stalled coordinator"
            : m.delayedAt !== undefined
              ? "slow room link"
              : "busy browser";
      }
    }
  }
  forget(id: number) {
    this.workers.delete(id);
    this.lobby.forget(id);
    this.loads.delete(id);
    this.blocked.delete(id);
  }
  reset() {
    this.workers.clear();
    this.loads.clear();
    this.lobby.clear();
  }
}
