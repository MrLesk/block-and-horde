import { Game, idle, COLS } from "../src/game.ts";
import { crowd } from "./crowd.mjs";
import assert from "node:assert/strict";

const timings = [];
const seed = crowd();
for (let sample = 0; sample < 12; sample++) {
  const game = new Game([], 0, structuredClone(seed));
  game.w.spawning = 0;
  for (let t = 0; t < 150; t++) {
    const input = { 1: { ...idle(), dx: t % 80 < 40 ? 1 : -1 }, 2: { ...idle(), dy: t % 80 < 40 ? -1 : 1 } };
    for (const p of game.w.players) p.inv = 99;
    const start = performance.now();
    game.step(input);
    if (sample > 1) timings.push(performance.now() - start);
    assert.equal(game.w.zombies.length, 1000);
  }
  assert.equal(new Set(game.w.zombies.map((z) => z.x + z.y * COLS)).size, 1000);
}
timings.sort((a, b) => a - b);
console.log("1,000 zombies, 2 moving targets. Simulation only, no rendering or network.");
console.table(
  [0.5, 0.95, 0.99].map((q) => ({
    percentile: q * 100,
    ms: timings[Math.floor(q * timings.length)].toFixed(3),
  })),
);
