import { COLS, ROWS, grid, idx } from "./grid.ts";
import { canFitGiant } from "./infected.ts";
import type { Player } from "./game.ts";

// Row and column zero are outside the arena. A Colossus has a 2×2
// footprint on even coordinates, so it uses the outermost legal stance.
function perimeter(stride: number) {
  const cells: number[] = [];
  const right = COLS - 2 * stride,
    bottom = ROWS - 2 * stride;
  for (let x = stride; x <= right; x += stride) cells.push(idx(x, stride), idx(x, bottom));
  for (let y = 2 * stride; y < bottom; y += stride) cells.push(idx(stride, y), idx(right, y));
  return cells;
}

export type Entrances = { single: number[]; giant: number[] };
export const entrances: Entrances = { single: perimeter(1), giant: perimeter(2) };
// Permanent structures must leave the outer lane open between waves.
export const isEntrance = (x: number, y: number) => x === 1 || x === COLS - 2 || y === 1 || y === ROWS - 2;
export const SAFE_DISTANCE = 10;

// Sample without replacement. If players cover the whole perimeter, take
// the farthest open tiles first. A blocked edge never moves a spawn inland.
export function spawnChoices(
  edge: Entrances,
  targets: Player[],
  teamSize: number,
  free: (i: number) => boolean,
  random: (n: number) => number,
) {
  const nearby: number[] = [];
  for (const p of targets) {
    const x = grid(p.x),
      y = grid(p.y);
    if (p.health && Math.min(x, y, COLS - 1 - x, ROWS - 1 - y) < SAFE_DISTANCE + 3) nearby.push(idx(x, y));
  }
  function clearance(i: number) {
    const x = i % COLS,
      y = Math.floor(i / COLS);
    let best = SAFE_DISTANCE;
    for (const at of nearby) {
      const d = Math.max(Math.abs(x - (at % COLS)), Math.abs(y - Math.floor(at / COLS)));
      if (d < best) best = d;
    }
    return best;
  }
  const choices: number[][] = [];
  // Only a large party can cover the whole edge with its safety zones.
  const minimum = teamSize < 16 ? SAFE_DISTANCE : 1;
  for (const i of edge.single) {
    if (!free(i)) continue;
    const n = clearance(i);
    if (n >= minimum) (choices[n] ??= []).push(i);
  }
  return {
    get clearance() {
      while (choices.length && !choices[choices.length - 1]?.length) choices.pop();
      return Math.max(0, choices.length - 1);
    },
    single() {
      const row = choices[this.clearance];
      if (!row?.length) return -1;
      const k = random(row.length);
      const i = row[k];
      row[k] = row[row.length - 1];
      row.pop();
      return i;
    },
    giant(minDistance: number) {
      const cells = edge.giant;
      if (!cells.length) return -1;
      const start = random(cells.length);
      const open = (i: number) => free(i) && clearance(i) >= minDistance;
      for (let k = 0; k < cells.length; k++) {
        const i = cells[(start + k) % cells.length];
        if (canFitGiant(i, open)) return i;
      }
      return -1;
    },
  };
}
