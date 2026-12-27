import test from "node:test";
import assert from "node:assert/strict";
import { Game, COLS, ROWS, CX, CY, WALK_STEP, coord, idle, props, terrain } from "../src/game.ts";
import { COLOSSUS, canFitGiant } from "../src/infected.ts";
import { entrances } from "../src/spawn.ts";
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

test("opening waves and reinforcements enter on all four outside edges, away from players", () => {
  for (const [px, py] of [
    [CX, CY],
    [1, 1],
    [1, ROWS - 2],
    [COLS - 2, 1],
    [COLS - 2, ROWS - 2],
  ]) {
    const sides = new Set();
    class ObservedGame extends Game {
      spawnAt(spot, ...args) {
        const x = spot % COLS,
          y = Math.floor(spot / COLS);
        assert.ok(inMap(x, y) && !terrain[spot] && !this.barriers[spot] && !this.crowd[spot]);
        assert.ok(Math.max(Math.abs(x - px), Math.abs(y - py)) >= 10);
        if (x === 1) sides.add("west");
        else if (x === COLS - 2) sides.add("east");
        else if (y === 1) sides.add("north");
        else if (y === ROWS - 2) sides.add("south");
        else assert.fail("Spawned inland at " + [x, y]);
        super.spawnAt(spot, ...args);
      }
    }
    const game = new ObservedGame([1], 42);
    Object.assign(game.w.players[0], { x: coord(px), y: coord(py) });
    game.step({});
    assert.equal(game.w.spawned, 20);
    for (let t = 0; t < 180 && game.w.spawning; t++) game.step({});
    assert.equal(game.w.spawned, 38);
    assert.equal(sides.size, 4);
  }
});

test("a Colossus starts in the outermost legal two-by-two footprint", () => {
  for (let seed = 0; seed < 28; seed++) {
    const game = new Game([1], seed * 101);
    game.w.wave = 10;
    game.startWave();
    const z = game.w.zombies.find((z) => z.kind === COLOSSUS);
    assert.ok(z.x === 2 || z.y === 2 || z.x === COLS - 4 || z.y === ROWS - 4);
    assert.ok(canFitGiant(idx(z.x, z.y), (i) => game.crowd[i] === z.id && !terrain[i]));
  }
});

test("the outside lane stays open for zombies and a wall can go one tile inside", () => {
  const g = new Game();
  const p = g.w.players[0];
  const before = p.barricades;
  for (const i of entrances.single) assert.equal(g.canPlace(i % COLS, Math.floor(i / COLS)), false);
  Object.assign(p, { x: coord(CX), y: coord(4) });
  const build = { ...idle(), action: 1, ay: coord(1) - p.y };
  assert.equal(g.construct(p, build), "Keep the map edge clear");
  assert.equal(p.barricades, before);
  assert.equal(g.construct(p, { ...build, ay: coord(2) - p.y }), undefined);
  assert.equal(p.barricades, before - 1);
  assert.ok(g.barriers[idx(CX, 2)]);
});

test("a blocked perimeter waits for space without losing a recovered spawn or moving it inland", () => {
  const g = new Game([1], 42);
  Object.assign(g.w, { wave: 3, spawning: 2, pendingSpawns: [[3, 2]] });
  for (const i of entrances.single) g.crowd[i] = -1;
  // An opening right beside a lone player is still unsafe.
  Object.assign(g.w.players[0], { x: coord(1), y: coord(1) });
  g.crowd[idx(2, 1)] = 0;
  g.step({});
  assert.equal(g.w.spawning, 2);
  assert.deepEqual(g.w.pendingSpawns, [[3, 2]]);
  assert.equal(g.w.zombies.length, 0);
  const pos = idx(CX, 1);
  g.crowd[pos] = 0;
  g.w.countdown = 0;
  g.step({});
  assert.equal(g.w.zombies[0].from, pos);
  assert.equal(g.w.spawning, 1);
  assert.deepEqual(g.w.pendingSpawns, [[4, 1]]);
});

test("a distant Walker takes ordinary steps all the way from the edge", () => {
  const g = new Game([1], 42);
  g.step({});
  const z = g.w.zombies[0];
  const initial = z.delay;
  for (let n = 0; n < initial + 20 * 30; n++) {
    const x = z.x,
      y = z.y;
    g.step({});
    if (n + 1 >= initial && (n + 1 - initial) % 20 === 0)
      assert.equal(Math.max(Math.abs(z.x - x), Math.abs(z.y - y)), 1);
    else assert.deepEqual([z.x, z.y], [x, y]);
  }
});
