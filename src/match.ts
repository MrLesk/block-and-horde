import type { Player, World } from "./game.ts";
import { cleanName, PlayerNames } from "./names.ts";
import type { Runtime } from "./regions/runtime.ts";
import type { Copy } from "./regions/state.ts";
import { MAX_PLAYERS } from "./session.ts";

// Match details stay on the players' devices. Only the game-wide totals
// and the final roster are sent to the public leaderboard service.
export type ResultRow = [id: number, kills: number, built: number, looted: number];
export type Finished = Pick<World, "wave" | "kills" | "tick">;
export const resultRow = (p: Player): ResultRow => [p.id, p.kills, p.built, p.looted];

export function areaResults(rt: Runtime, only?: number): ResultRow[] {
  return rt.sector ? copyResults(rt.sector, only) : [];
}

export function copyResults(part: Copy, only?: number): ResultRow[] {
  const rows = new Map<number, ResultRow>();
  const add = (p: Player) => {
    if (only === undefined || p.id === only) rows.set(p.id, resultRow(p));
  };
  // The player can be in flight between areas when the host pauses.
  // Read the copy in the outbound transfer until its new owner replies.
  for (const { op } of part.m.out) if (op.k === "arrive") add(op.p);
  for (const p of part.w.players) add(p);
  return [...rows.values()];
}

const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= 0xffffffff;
export const validRow = (row: unknown): row is ResultRow =>
  Array.isArray(row) && row.length === 4 && row[0] > 0 && row.every(count);
export function validResults(rows: unknown): rows is ResultRow[] {
  return Array.isArray(rows) && rows.length <= MAX_PLAYERS && rows.every(validRow);
}
export function validFinish(result: Finished) {
  return !!result && count(result.wave) && count(result.kills) && count(result.tick);
}

// Keep former players separate from the live seats used by the game and
// public score. The area that owned a fighter can supply a newer row after
// the room has already removed its name and connection.
export type Departure = { name: string; row: ResultRow };
export class Departures {
  private players = new Map<number, Departure>();
  snapshot() {
    return [...this.players.values()];
  }
  // Resolve duplicate names across the whole match without changing
  // the labels above players who are still on the field.
  labels(active: PlayerNames, seats: number[]) {
    if (!this.players.size) return active;
    const labels = new PlayerNames();
    for (const { row, name } of this.players.values()) labels.set(row[0], name);
    for (const id of seats) labels.set(id, active.get(id));
    return labels;
  }
  restore(entries: unknown) {
    this.players.clear();
    if (Array.isArray(entries)) for (const entry of entries) this.record(entry);
  }
  record(entry: Departure) {
    if (!validRow(entry?.row)) return;
    const { row } = entry;
    const previous = this.players.get(row[0]);
    if (previous) return this.update(row);
    const saved = { name: cleanName(entry.name), row };
    this.players.set(row[0], saved);
    return saved;
  }
  update(row: ResultRow) {
    const previous = this.players.get(row[0]);
    if (!previous) return;
    const best = merge(previous.row, row);
    if (best === previous.row) return;
    const saved = { name: previous.name, row: best };
    this.players.set(row[0], saved);
    return saved;
  }
}

function merge(a: ResultRow, b: ResultRow): ResultRow {
  if (a[1] >= b[1] && a[2] >= b[2] && a[3] >= b[3]) return a;
  return [a[0], Math.max(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

// Each primary replies once. A crossing can appear at both ends, with
// different delivery times. All three counters only increase within a run.
export class MatchResults {
  readonly waiting: Set<number>;
  private rows = new Map<number, ResultRow>();
  constructor(owners: number[]) {
    this.waiting = new Set(owners);
  }
  accept(id: number, rows: ResultRow[]) {
    if (!this.waiting.has(id) || !validResults(rows)) return false;
    this.waiting.delete(id);
    for (const row of rows) {
      const current = this.rows.get(row[0]);
      this.rows.set(row[0], current ? merge(current, row) : [...row]);
    }
    return !this.waiting.size;
  }
  list(seats: Iterable<number>) {
    const result: ResultRow[] = [];
    for (const id of seats) {
      const row = this.rows.get(id);
      if (row) result.push(row);
    }
    return result;
  }
}
