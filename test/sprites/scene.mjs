import {
  ACTIVE_LIMIT,
  Game,
  HZ,
  PISTOL,
  PULSE,
  SHOTGUN,
  BAZOOKA,
  MINIGUN,
  idle,
  terrain,
  variants,
  zombieKind,
} from "../../src/game.ts";
import { CX, CY, COLS, ROWS, S, idx, coord } from "../../src/grid.ts";
import { COLOSSUS } from "../../src/infected.ts";
import { charge, throwX, throwY } from "../../src/charge.ts";
import { directions as angles } from "../../src/sprite-layout.ts";

export const scenes = [
  { title: "Duo", players: 2, zombies: 112, giants: 1, wave: 10 },
  { title: "Horde", players: 100, zombies: ACTIVE_LIMIT, giants: 4, wave: 25 },
  { title: "Stress", players: 100, zombies: ACTIVE_LIMIT, giants: 24, wave: 25 },
];
// Replay the visible windup and all rush strides before impact at 60 samples/s.
const cycle = charge.windup + (charge.strides - 1) * charge.stride;
export const frames = cycle * 2;

function facing(from, to) {
  const d = to - from;
  return (Math.abs(d) >= COLS ? (d > 0 ? 1 : 3) : d > 0 ? 0 : 2) * (angles / 4);
}

// Read the locked lane, never the current location of a dodging player.
export function chargeFrame(z, target, reduced) {
  const at = idx(z.x, z.y);
  const end = facing(at, target);
  if (z.charge.phase !== "windup") return [end, 2];
  const elapsed = charge.windup - z.delay;
  if (elapsed >= charge.windup / 2) return [end, 1];
  if (reduced || z.from === at) return [end, 0];
  const start = facing(z.from, at);
  const turn = ((end - start + angles * 1.5) % angles) - angles / 2;
  const progress = Math.min(1, elapsed / (charge.windup * 0.32));
  return [(start + Math.round(progress * turn) + angles) % angles, 0];
}

function lanes(count, direction) {
  if (!count) return [];
  if (count === 1) return [[-8 * throwX[direction], -8 * throwY[direction], direction]];
  if (count === 4)
    return [
      [-6, -2, 0],
      [2, -6, 1],
      [6, 2, 2],
      [-2, 6, 3],
    ];
  const lanes = [];
  for (let x = -8; x <= 8; x += 4)
    for (let y = -8; y <= 8; y += 4)
      if (x || y) lanes.push([x, y, Math.abs(x) > Math.abs(y) ? (x > 0 ? 2 : 0) : y > 0 ? 3 : 1]);
  return lanes;
}

// Synthetic snapshots. No peer, simulation or particle RNG runs in the measured interval.
export function scene(arena, spec, direction = 0) {
  const game = new Game(
    Array.from({ length: spec.players }, (_, i) => i + 1),
    613,
  );
  const w = game.w;
  w.wave = spec.wave;
  w.intermission = 0;
  const blocked = new Set(w.players.map((p) => idx(Math.floor(p.x / S), Math.floor(p.y / S))));
  const giants = lanes(spec.giants, direction).map(([dx, dy, d], i) => {
    const x = CX + dx,
      y = CY + dy,
      start = idx(x, y);
    const target = idx(x + 2 * charge.strides * throwX[d], y + 2 * charge.strides * throwY[d]);
    const z = { id: w.nextId++, x, y, hp: variants[COLOSSUS].hp, kind: COLOSSUS, hit: 0 };
    w.zombies.push(z);
    for (const cell of [start, start + 1, start + COLS, start + COLS + 1]) blocked.add(cell);
    return { z, x, y, d, target, offset: Math.floor((i * cycle) / spec.giants) };
  });
  const crowd = [];
  while (w.zombies.length < spec.zombies) {
    const x = game.random(COLS - 2) + 1,
      y = game.random(ROWS - 2) + 1,
      cell = idx(x, y);
    if (terrain[cell] || blocked.has(cell) || game.barriers[cell]) continue;
    if (spec.players === 2 && (Math.abs(x - CX) > 18 || Math.abs(y - CY) > 12 || Math.abs(y - CY) < 4))
      continue;
    blocked.add(cell);
    const kind = zombieKind(spec.wave, 1024 + w.zombies.length);
    const z = { id: w.nextId++, x, y, from: cell, kind, hp: variants[kind].hp, hit: 0 };
    w.zombies.push(z);
    const axis = spec.mixed ? z.id % 3 : 0;
    crowd.push({ z, x, y, dx: axis === 1 ? 0 : x < CX ? -1 : 1, dy: axis === 0 ? 0 : y < CY ? -1 : 1 });
  }
  const starts = w.players.map((p) => ({ x: p.x, y: p.y }));
  const weapons = spec.wave < 3 ? [PISTOL, PULSE] : [PISTOL, PULSE, SHOTGUN, BAZOOKA, MINIGUN];
  if (spec.mixed) for (const p of w.players) p.gun = p.slot = weapons[p.id % weapons.length];
  const input = { ...idle(), slot: PULSE, ax: -72 };
  const preview = { touch: matchMedia("(pointer: coarse)").matches, targeting: false, salvage: false };
  const path = () => "direct",
    label = (id) => "P" + id;
  const shots = w.players.slice(0, 8).map((p, i) => ({
    mine: !i,
    gun: PULSE,
    x: p.x,
    y: p.y - 7,
    tx: p.x + (i % 2 ? 110 : -110),
    ty: p.y - 36,
    end: 0,
  }));
  function prepare(frame) {
    const tick = (w.tick = 900 + Math.floor(frame / 2));
    const now = 10000 + (frame * 500) / HZ;
    for (const { z, x, y, d, target, offset } of giants) {
      const t = (tick - 900 + offset) % cycle,
        rush = t - charge.windup;
      const steps = rush < 0 ? 0 : 1 + Math.floor(rush / charge.stride);
      z.x = x + steps * 2 * throwX[d];
      z.y = y + steps * 2 * throwY[d];
      const prev = rush < 0 ? (d + 1) % 4 : d;
      z.from = idx(z.x - 2 * throwX[prev], z.y - 2 * throwY[prev]);
      z.moved = rush < 0 ? tick - charge.stride : tick - (rush % charge.stride);
      z.charge = { phase: rush < 0 ? "windup" : "rush", target };
      z.delay = rush < 0 ? -rush : charge.stride - (rush % charge.stride);
      z.hit = Number(t === charge.windup - 3);
    }
    for (const { z, x, y, dx, dy } of crowd) {
      const period = variants[z.kind].stepTicks;
      z.moved = tick - ((tick + z.id) % period);
      const phase = Math.floor((tick + z.id) / period) % 2;
      z.x = x + phase * dx;
      z.y = y + phase * dy;
      z.from = idx(x + (1 - phase) * dx, y + (1 - phase) * dy);
      if (spec.mixed) z.hit = Number((tick + 17 * z.id) % 29 < 2);
      z.delay = period - (tick - z.moved);
    }
    for (const p of w.players) p.walk = (tick + p.id) % 24;
    w.players[0].x = coord(CX) + Math.round(6 * Math.sin(frame / 12));
    if (spec.mixed) {
      input.slot = weapons[Math.floor(frame / 12) % weapons.length];
      input.ax = Math.round(72 * Math.cos((frame * Math.PI * 2) / frames));
      input.ay = Math.round(72 * Math.sin((frame * Math.PI * 2) / frames));
      w.players.forEach((p, i) => {
        const t = (tick + i * 6) / 8;
        p.x = starts[i].x + Math.round(9 * Math.cos(t));
        p.y = starts[i].y + Math.round(9 * Math.sin(t));
      });
    }
    for (const [i, shot] of shots.entries()) {
      shot.end = now + 84 - ((tick * 17 + 41 * i) % 84);
      if (spec.mixed) {
        const p = w.players[i];
        shot.x = p.x;
        shot.y = p.y - 7;
        shot.tx = shot.x + Math.round(95 * Math.cos(i + tick / 10));
        shot.ty = shot.y + Math.round(95 * Math.sin(i + tick / 10));
        const len = Math.hypot(shot.tx - shot.x, shot.ty - shot.y);
        if (i)
          arena.aim.set(p.id, {
            x: (shot.tx - shot.x) / len,
            y: (shot.ty - shot.y) / len,
            until: shot.end + 56,
            gun: p.gun,
          });
      }
    }
    arena.streaks = shots;
    return now;
  }
  function draw(frame, now) {
    arena.draw(game, 1, input, preview, now, (frame % 2) / 2, false, path, label);
  }
  return { prepare, draw, w };
}
