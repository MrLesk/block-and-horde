import type { World } from "./game.ts";
import { cleanName, type PlayerNames } from "./names.ts";

// Seat numbers distinguish players with the same name and unnamed players.
// The roster is private. The public board only receives the summary below.
export type Finish = {
  wave: number;
  kills: number;
  ticks: number;
  roster: [number, string][];
};
export type Standing = {
  host: string;
  players: number;
  wave: number;
  kills: number;
  seconds: number;
};
export function finish(w: World, ids: number[], names: PlayerNames | undefined, soloName: string): Finish {
  const snapshot = new Map(names?.snapshot());
  return {
    wave: w.wave,
    kills: w.kills,
    ticks: w.tick,
    roster: ids.map((id) => [id, names ? (snapshot.get(id) ?? "") : cleanName(soloName)]),
  };
}
