import { COLS, H, ROWS, W, type Player } from "./game.ts";

// An input names a piece of the arena, never the browser responsible for it.
// Zero is reserved for old clients. 30 areas fit the five spare input bits.
export const AREA_COLS = 6,
  AREA_ROWS = 5,
  AREA_COUNT = AREA_COLS * AREA_ROWS;
export const areaWidth = COLS / AREA_COLS;
export const tileArea = (x: number, y: number) =>
  1 + Math.floor(x / areaWidth) + AREA_COLS * Math.floor(y / (ROWS / AREA_ROWS));
export const eastern = (x: number) => x % areaWidth >= areaWidth / 2;
export function areaOf(p: Pick<Player, "x" | "y">) {
  const x = Math.max(0, Math.min(AREA_COLS - 1, Math.floor(p.x / (W / AREA_COLS))));
  const y = Math.max(0, Math.min(AREA_ROWS - 1, Math.floor(p.y / (H / AREA_ROWS))));
  return 1 + x + y * AREA_COLS;
}

// Most significant bits choose west/east, then north/south. Each further
// bit halves the range again. The original 5-bit address stays on inputs.
export const LEAVES = 16;
export const CELL_COUNT = AREA_COUNT * LEAVES;
export function cellAddress(x: number, y: number) {
  const x4 = Math.floor((4 * (x % areaWidth)) / areaWidth);
  const height = ROWS / AREA_ROWS;
  const y4 = Math.floor((4 * (y % height)) / height);
  return (tileArea(x, y) - 1) * LEAVES + ((x4 & 2) << 2) + ((y4 & 2) << 1) + ((x4 & 1) << 1) + (y4 & 1);
}
