import { Game, terrain, COLS, ROWS, CX, CY, variants, zombieKind } from "../src/game.ts";

export function crowd(ids = [1, 2]) {
  const g = new Game(ids, 500);
  g.w.zombies = [];
  g.crowd.fill(0);
  g.w.wave = 22;
  g.startWave();
  for (const p of g.w.players) p.inv = 1e5;
  while (g.w.zombies.length < 1000) {
    const x = g.random(COLS - 2) + 1,
      y = g.random(ROWS - 2) + 1,
      i = x + y * COLS;
    if (terrain[i] || g.crowd[i] || g.barriers[i] || Math.hypot(x - CX, y - CY) < 6) continue;
    const id = g.w.nextId++;
    const kind = zombieKind(g.w.wave, g.w.spawned++);
    const type = variants[kind];
    g.w.zombies.push({
      id,
      kind,
      x,
      y,
      from: i,
      moved: -30,
      delay: g.random(type.stepTicks) + 1,
      hp: type.hp,
      hit: 0,
    });
    g.crowd[i] = id;
  }
  g.w.spawning = 0;
  return g.w;
}
