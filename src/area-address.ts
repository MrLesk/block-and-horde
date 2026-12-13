import { H, W, type Player } from "./game.ts";

// An input names a piece of the arena, never the browser responsible for it.
// Zero is reserved for old clients. 30 areas fit the five spare input bits.
export const AREA_COLS = 6,
  AREA_ROWS = 5,
  AREA_COUNT = AREA_COLS * AREA_ROWS;
export function areaOf(p: Pick<Player, "x" | "y">) {
  const x = Math.max(0, Math.min(AREA_COLS - 1, Math.floor(p.x / (W / AREA_COLS))));
  const y = Math.max(0, Math.min(AREA_ROWS - 1, Math.floor(p.y / (H / AREA_ROWS))));
  return 1 + x + y * AREA_COLS;
}
