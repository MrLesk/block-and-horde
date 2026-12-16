import { COLOSSUS, canFitGiant } from "../src/infected.ts";
import { Game, terrain, COLS, ROWS, CX, CY, zombieKind } from "../src/game.ts";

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
    const kind = zombieKind(g.w.wave, g.w.spawned);
    if (kind === COLOSSUS && !canFitGiant(i, (j) => !terrain[j] && !g.crowd[j] && !g.barriers[j])) continue;
    g.spawnAt(i, g.w.nextId++, g.w.spawned++, kind);
  }
  g.w.spawning = 0;
  return g.w;
}
