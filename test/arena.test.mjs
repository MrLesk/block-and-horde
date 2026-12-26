import test from "node:test";
import assert from "node:assert/strict";
import { Game, COLS, ROWS, CX, CY, WALK_STEP, coord, idle, props, terrain } from "../src/game.ts";
import { idx, inMap } from "../src/grid.ts";

test("the 168 by 120 arena has no overlapping props or isolated pockets of floor", () => {
  assert.deepEqual([COLS, ROWS], [168, 120]);
  const game = new Game();
  game.paths(game.w.players);
  const occupied = props.reduce((sum, p) => sum + p.w * p.h, 0);
  assert.equal(
    terrain.reduce((a, b) => a + b),
    occupied,
  );
  for (let y = 1; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) {
      const i = idx(x, y);
      if (!terrain[i]) assert.notEqual(game.distance[i], 65535, `No route to camp from ${x},${y}`);
    }
});

test("a survivor can walk from camp around the full outer road with the starting walls intact", () => {
  const game = new Game();
  const p = game.w.players[0];
  const east = CX + 50,
    west = CX - 50,
    north = CY - 34,
    south = CY + 34;
  for (const [x, y] of [
    [east, CY],
    [east, south],
    [west, south],
    [west, north],
    [east, north],
    [east, CY],
  ]) {
    const dx = coord(x) - p.x,
      dy = coord(y) - p.y;
    const input = { ...idle(), dx: Math.sign(dx), dy: Math.sign(dy) };
    const steps = (Math.abs(dx) + Math.abs(dy)) / WALK_STEP;
    for (let i = 0; i < steps; i++) game.move(p, input);
    assert.deepEqual([p.x, p.y], [coord(x), coord(y)]);
  }
});

test("the first wave still spawns nearby when the survivor reaches any corner", () => {
  for (const x of [1, COLS - 2])
    for (const y of [1, ROWS - 2]) {
      const game = new Game([1], 42);
      Object.assign(game.w.players[0], { x: coord(x), y: coord(y) });
      game.w.wave = 1;
      game.startWave();
      assert.ok(game.w.zombies.length > 0);
      for (const z of game.w.zombies) {
        assert.ok(inMap(z.x, z.y) && !terrain[idx(z.x, z.y)]);
        const distance = Math.max(Math.abs(z.x - x), Math.abs(z.y - y));
        assert.ok(distance >= 12 && distance <= 18);
      }
    }
});
