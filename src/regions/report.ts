import type { Directory, Rect } from "./layout.ts";
import type { Runtime } from "./runtime.ts";

// On-demand pause report. Only numeric counters leave the area, never a
// scene, a network address, a display name or the code for the room.
export type Reading = {
  area: number;
  tick: number;
  steps: number;
  backlog: number;
  copies: number;
  lag: number;
  players: number;
  zombies: number;
  walls: number;
  crossings: number;
  shots: number;
  inputs: number;
  changes: number;
  received: number;
  sent: number;
  stalls: number;
};
const fields: (keyof Reading)[] = [
  "area",
  "tick",
  "steps",
  "backlog",
  "copies",
  "lag",
  "players",
  "zombies",
  "walls",
  "crossings",
  "shots",
  "inputs",
  "changes",
  "received",
  "sent",
  "stalls",
];

export function reading(rt: Runtime): Reading | undefined {
  const part = rt.sector;
  if (!part) return;
  return {
    area: rt.worker,
    tick: rt.committedTick,
    steps: rt.stats.steps,
    backlog: rt.journal.backlog,
    copies: rt.backupLag.filter(([, lag]) => lag === 0).length,
    lag: Math.max(0, ...rt.backupLag.map(([, lag]) => lag)),
    players: part.w.players.length,
    zombies: part.w.zombies.length,
    walls: part.w.walls.length,
    crossings: part.stats.departures,
    shots: part.stats.shots,
    inputs: rt.stats.clientInputs,
    changes: rt.stats.remoteActions,
    received: rt.stats.receivedBytes,
    sent: rt.stats.sentBytes,
    stalls: rt.stats.stalls,
  };
}
export function validReading(s: Reading | undefined) {
  return (
    !!s &&
    fields.every((key) => Number.isSafeInteger(s[key]) && s[key] >= 0) &&
    Object.keys(s).length === fields.length
  );
}
export type RegionReport = {
  version: number;
  owner: number;
  seats: number;
  ownerSteps: number;
  visiblePlayers: number;
  regions: (Reading & { rect: Rect; id: number; backups: number[] })[];
};

export class Survey {
  private d: Directory;
  private rows = new Map<number, Reading>();
  constructor(d: Directory) {
    this.d = d;
  }
  add(id: number, s: Reading) {
    if (
      !validReading(s) ||
      s.area >= this.d.layout.regions.length ||
      this.d.layout.workers[s.area] !== id ||
      s.copies > this.d.backups(s.area).length
    )
      return;
    this.rows.set(s.area, s);
  }
  report(
    version: number,
    owner: number,
    ownerSteps: number,
    visiblePlayers: number,
  ): RegionReport | undefined {
    const { workers, regions } = this.d.layout;
    if (this.rows.size !== regions.length) return;
    return {
      version,
      owner,
      seats: this.d.seats.size,
      ownerSteps,
      visiblePlayers,
      regions: regions.map((rect, i) => ({
        ...this.rows.get(i)!,
        rect,
        id: workers[i],
        backups: this.d.backups(i).map((a) => workers[a]),
      })),
    };
  }
}
