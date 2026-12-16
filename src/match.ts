import type { Player, World } from "./game.ts";
import type { Runtime } from "./regions/runtime.ts";
import { MAX_PLAYERS } from "./session.ts";

// Match details stay on the players' devices. Only the game-wide totals
// and the final roster are sent to the public leaderboard service.
export type ResultRow = [id: number, kills: number, built: number, looted: number];
export type Finished = Pick<World, "wave" | "kills" | "tick">;
export const resultRow = (p: Player): ResultRow => [p.id, p.kills, p.built, p.looted];

export function areaResults(rt: Runtime): ResultRow[] {
  const part = rt.sector;
  if (!part) return [];
  const rows = new Map<number, ResultRow>();
  // The player can be in flight between areas when the host pauses.
  // Read the copy in the outbound transfer until its new owner replies.
  for (const { op } of part.m.out) if (op.k === "arrive") rows.set(op.p.id, resultRow(op.p));
  for (const p of part.w.players) rows.set(p.id, resultRow(p));
  return [...rows.values()];
}

const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= 0xffffffff;
export function validResults(rows: unknown): rows is ResultRow[] {
  return (
    Array.isArray(rows) &&
    rows.length <= MAX_PLAYERS &&
    rows.every((row) => Array.isArray(row) && row.length === 4 && row[0] > 0 && row.every(count))
  );
}
export function validFinish(result: Finished) {
  return !!result && count(result.wave) && count(result.kills) && count(result.tick);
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
      if (!current) this.rows.set(row[0], [...row]);
      else for (let i = 1; i < row.length; i++) current[i] = Math.max(current[i], row[i]);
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
