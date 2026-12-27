import { COLS, ROWS, idx } from "./grid.ts";
import { canFitGiant } from "./infected.ts";

// A Walker takes one step per 20 ticks. From 26 tiles out it needs about
// ten seconds to reach automatic firing range, even on a straight path.
export const SPAWN_MIN = 26,
  SPAWN_MAX = 32,
  SAFE_DISTANCE = 10;
export const isEntrance = (x: number, y: number) => x === 1 || x === COLS - 2 || y === 1 || y === ROWS - 2;

// Diagonal moves count as one step. Two sweeps give the distance to the
// nearest living player, independent of party size and player ordering.
function distances(players: number[]) {
  const d = new Uint8Array(COLS * ROWS).fill(255);
  for (const i of players) d[i] = 0;
  for (let y = 1; y < ROWS - 1; y++)
    for (let i = idx(1, y); i < idx(COLS - 1, y); i++)
      d[i] = Math.min(d[i], 1 + Math.min(d[i - 1], d[i - COLS - 1], d[i - COLS], d[i - COLS + 1]));
  for (let y = ROWS - 2; y > 0; y--)
    for (let i = idx(COLS - 2, y); i > idx(0, y); i--)
      d[i] = Math.min(d[i], 1 + Math.min(d[i + 1], d[i + COLS + 1], d[i + COLS], d[i + COLS - 1]));
  return d;
}

// The preferred band goes around the whole team. If it disappears when
// players spread out, use the outermost lane, farthest open tiles first.
export function spawnChoices(
  players: number[],
  teamSize: number,
  free: (i: number) => boolean,
  random: (n: number) => number,
  bounds = { left: 0, top: 0, right: COLS, bottom: ROWS },
) {
  const left = Math.max(1, bounds.left),
    top = Math.max(1, bounds.top),
    right = Math.min(COLS - 1, bounds.right),
    bottom = Math.min(ROWS - 1, bounds.bottom);
  const d = distances(players);
  // Four players spaced across the map can leave a narrow gap down the
  // middle. Prefer the edges once the team covers three quarters of the area.
  const quarter = ((right - left) * (bottom - top)) / 4;
  let outside = 0;
  for (let y = top; y < bottom && outside <= quarter; y++)
    for (let x = left; x < right; x++) if (d[idx(x, y)] > SPAWN_MAX) outside++;
  const inBand = (near: number) => outside > quarter && near >= SPAWN_MIN && near <= SPAWN_MAX;
  const band = SPAWN_MIN + 1;
  const choices: number[][] = [];
  let farthestEdge = 0;
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const i = idx(x, y);
      const near = d[i];
      if (!near) continue;
      const preferred = inBand(near);
      if (isEntrance(x, y)) farthestEdge = Math.max(farthestEdge, near);
      else if (!preferred) continue;
      if (!free(i)) continue;
      (choices[preferred ? band : Math.min(near, SPAWN_MIN)] ??= []).push(i);
    }

  // Only players covering the perimeter can shorten the safety distance.
  // When other zombies fill the safe tiles, wait for them to move.
  const minimum = teamSize < 16 ? SAFE_DISTANCE : Math.min(SAFE_DISTANCE, farthestEdge);
  function best() {
    // A Colossus placed earlier in this batch may now occupy four candidates.
    while (choices.length) {
      const row = choices[choices.length - 1];
      while (row?.length && !free(row[row.length - 1])) row.pop();
      if (row?.length) break;
      choices.pop();
    }
    return choices.length - 1;
  }
  return {
    get clearance() {
      const rank = best();
      // Keep the area hint within four bits. A preferred spawn beats any edge.
      if (rank < minimum) return 0;
      return rank === band ? SAFE_DISTANCE + 1 : Math.min(rank, SAFE_DISTANCE);
    },
    single() {
      while (this.clearance) {
        const row = choices[choices.length - 1];
        const k = random(row.length);
        const i = row[k];
        row[k] = row[row.length - 1];
        row.pop();
        if (free(i)) return i;
      }
      return -1;
    },
    giant(minDistance: number) {
      // Area boundaries are even. An even anchor keeps all four tiles with
      // the same owner, including at the outermost legal 2×2 stance.
      let spot = -1,
        rank = 0,
        count = 0;
      for (let y = top + (top % 2); y + 1 < bottom; y += 2)
        for (let x = left + (left % 2); x + 1 < right; x += 2) {
          const i = idx(x, y);
          const near = Math.min(d[i], d[i + 1], d[i + COLS], d[i + COLS + 1]);
          if (near < minDistance) continue;
          const preferred = inBand(near);
          if (!preferred && x !== 2 && y !== 2 && x !== COLS - 4 && y !== ROWS - 4) continue;
          const score = preferred ? band : Math.min(near, SPAWN_MIN);
          if (score < rank || !canFitGiant(i, free)) continue;
          if (score > rank) {
            rank = score;
            count = 0;
          }
          if (random(++count) === 0) spot = i;
        }
      return spot;
    },
  };
}
