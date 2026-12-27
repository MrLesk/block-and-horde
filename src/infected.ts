import type { Player, TurretTarget, Zombie } from "./game.ts";
import { S, COLS, ROWS, grid, coord, idx, inMap } from "./grid.ts";

// The first five IDs are already used by replays and network snapshots.
export const LASHER = 5,
  BLOATER = 6,
  COLOSSUS = 7;

// Timings are in simulation steps per cell. Only the mix changes between waves.
export const variants = [
  { name: "Walker", wave: 1, stepTicks: 20, hp: 1, bite: 10, force: 4, heavy: false, share: 0, drop: 2 },
  { name: "Runner", wave: 3, stepTicks: 8, hp: 1, bite: 8, force: 4, heavy: false, share: 26, drop: 5 },
  { name: "Brute", wave: 5, stepTicks: 23, hp: 3, bite: 24, force: 24, heavy: true, share: 17, drop: 9 },
  { name: "Armored", wave: 8, stepTicks: 18, hp: 5, bite: 14, force: 8, heavy: true, share: 18, drop: 13 },
  { name: "Ravager", wave: 12, stepTicks: 10, hp: 3, bite: 20, force: 10, heavy: false, share: 23, drop: 18 },
  { name: "Lasher", wave: 4, stepTicks: 18, hp: 2, bite: 12, force: 6, heavy: false, share: 5, drop: 7 },
  { name: "Bloater", wave: 7, stepTicks: 21, hp: 3, bite: 18, force: 14, heavy: true, share: 6, drop: 12 },
  {
    name: "Colossus",
    wave: 10,
    stepTicks: 42,
    hp: 40,
    bite: 42,
    force: 120,
    heavy: true,
    share: 0,
    drop: 100,
  },
] as const;

export const debutOrder = variants.map((_, kind) => kind).sort((a, b) => variants[a].wave - variants[b].wave);
export const colossiPerWave = (wave: number) =>
  Math.max(0, 1 + Math.floor((wave - variants[COLOSSUS].wave) / 5));

// Mix the victim or map object with the seed without consuming a spawn roll.
export function lootRoll(seed: number, id: number) {
  const key = seed ^ Math.imul(id, 0x9e3779b1);
  const mix = Math.imul(key ^ (key >>> 16), 0x45d9f3b);
  return ((mix ^ (mix >>> 16)) >>> 0) % 100;
}
export function dropsCrate(seed: number, id: number, kind: number) {
  return lootRoll(seed, id) < variants[kind].drop;
}
export function zombieKind(wave: number, spawned: number) {
  // Ordinals belong to the whole wave. Splitting a camp or adding more
  // players must never give each area a new giant.
  if (spawned % 64 === 0 && spawned / 64 < colossiPerWave(wave)) return COLOSSUS;
  // Spread the percentages through each group of 100, including small opening groups.
  let roll = (spawned * 37 + 3) % 100;
  for (const kind of debutOrder) {
    const type = variants[kind];
    if (wave < type.wave) break;
    roll -= Math.min(type.share, 4 + 3 * (wave - type.wave));
    if (roll < 0) return kind;
  }
  return 0;
}

// A Colossus owns four cells under one ID. Its top-left anchor and all
// area borders are even, so a stride always moves the whole footprint.
export const wideCells = [0, 1, COLS, COLS + 1] as const;
export function canFitGiant(i: number, free: (cell: number) => boolean) {
  const x = i % COLS,
    y = Math.floor(i / COLS);
  return (
    !(x % 2 || y % 2) && inMap(x, y) && inMap(x + 1, y + 1) && wideCells.every((offset) => free(i + offset))
  );
}
export function occupy(crowd: Int32Array, z: Zombie, value = z.id) {
  const i = idx(z.x, z.y);
  crowd[i] = value;
  if (z.kind === COLOSSUS) crowd[i + 1] = crowd[i + COLS] = crowd[i + COLS + 1] = value;
}
export const hitRadius = (z: Zombie) => (z.kind === COLOSSUS ? 16 : 9);
export const center = (z: Zombie, axis: "x" | "y") => coord(z[axis]) + (z.kind === COLOSSUS ? S / 2 : 0);

// Short attacks cannot pass through a wall or cut through a blocked corner.
// Check the cells crossed by the segment between the two tile centers.
export function obstruction(x: number, y: number, tx: number, ty: number, blocked: (i: number) => boolean) {
  const dx = Math.abs(tx - x),
    dy = Math.abs(ty - y);
  const sx = Math.sign(tx - x),
    sy = Math.sign(ty - y);
  for (let a = 1, b = 1; x !== tx || y !== ty;) {
    const nextX = a * dy,
      nextY = b * dx;
    if (nextX === nextY) {
      if (blocked(idx(x + sx, y))) return idx(x + sx, y);
      if (blocked(idx(x, y + sy))) return idx(x, y + sy);
    }
    if (nextX <= nextY) {
      x += sx;
      a += 2;
    }
    if (nextY <= nextX) {
      y += sy;
      b += 2;
    }
    if (blocked(idx(x, y))) return idx(x, y);
  }
  return -1;
}

const steps = [-2 * COLS, 2, 2 * COLS, -2];
const count = COLS * ROWS;
const nearest = (n: number, start: number) => Math.max(start, Math.min(start + 1, n));

// A one-tile route may lead into a gap too narrow for a giant. Search the
// smaller graph of legal 2x2 stances only on a giant's turn. A target in
// a narrow alley can still be reached by a swing from the nearest edge.
export class ColossusPath {
  private open = new Uint8Array(count);
  private first = new Int16Array(count);
  private queue = new Uint16Array(count / 4);
  private targets: (Player | TurretTarget | undefined)[] = new Array(count);
  private solid: (i: number) => boolean;
  constructor(terrain: Uint8Array) {
    this.solid = (i) => !!terrain[i];
    for (let y = 2; y < ROWS - 2; y += 2)
      for (let x = 2; x < COLS - 2; x += 2) {
        const i = idx(x, y);
        if (wideCells.every((offset) => !terrain[i + offset])) this.open[i] = 1;
      }
  }
  route(z: Zombie, goals: (Player | TurretTarget)[], crowd: Int32Array) {
    const { targets, first, queue, open } = this;
    targets.fill(undefined);
    for (const p of goals) {
      if ("health" in p && !p.health) continue;
      const tx = grid(p.x),
        ty = grid(p.y);
      for (let y = (ty - 2) & ~1; y <= ty + 2; y += 2)
        for (let x = (tx - 2) & ~1; x <= tx + 2; x += 2) {
          if (!inMap(x, y)) continue;
          const at = idx(x, y);
          const current = targets[at];
          if (!open[at] || (current && !("inv" in current && current.inv))) continue;
          if (obstruction(nearest(tx, x), nearest(ty, y), tx, ty, this.solid) < 0) targets[at] = p;
        }
    }
    const start = idx(z.x, z.y);
    if (targets[start]) return { target: targets[start] };
    first.fill(-1);
    first[start] = start;
    queue[0] = start;
    let end = 1;
    for (let n = 0; n < end; n++) {
      const i = queue[n];
      for (let k = 0; k < 4; k++) {
        const j = i + steps[(k + z.id) % 4];
        if (!open[j] || first[j] !== -1) continue;
        // A Colossus shoulders smaller zombies aside. Reservations and
        // another giant (one ID in adjacent cells) are solid obstacles.
        if (
          i === start &&
          ((crowd[j] && crowd[j] === crowd[j + 1]) || wideCells.some((offset) => crowd[j + offset] < 0))
        )
          continue;
        first[j] = i === start ? j : first[i];
        if (targets[j]) return { step: first[j] };
        queue[end++] = j;
      }
    }
    return {};
  }
}
