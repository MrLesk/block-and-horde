import test from "node:test";
import assert from "node:assert/strict";
import { Game, COLS, ROWS, CX, CY, WALK_STEP, coord, idle, props, terrain } from "../src/game.ts";
import { COLOSSUS, canFitGiant } from "../src/infected.ts";
import { isEntrance } from "../src/spawn.ts";
import { grid, idx, inMap } from "../src/grid.ts";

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

const distanceTo = (x, y, players) =>
  Math.min(
    ...players.filter((p) => p.health).map((p) => Math.max(Math.abs(x - grid(p.x)), Math.abs(y - grid(p.y)))),
  );

test("opening packs and reinforcements surround living players at 26 to 32 tiles, even near corners", () => {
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
        const d = distanceTo(x, y, this.w.players);
        assert.ok(d >= 26 && d <= 32, "unexpected spawn distance " + d);
        if (Math.abs(x - px) >= Math.abs(y - py)) sides.add(x < px ? "west" : "east");
        else sides.add(y < py ? "north" : "south");
        super.spawnAt(spot, ...args);
      }
    }
    const game = new ObservedGame([1], 42);
    Object.assign(game.w.players[0], { x: coord(px), y: coord(py) });
    game.step({});
    assert.equal(game.w.spawned, 20);
    for (let t = 0; t < 180 && game.w.spawning; t++) game.step({});
    assert.equal(game.w.spawned, 38);
    assert.equal(sides.size, px === CX ? 4 : 2);
  }
});

test("reinforcements follow the current team and ignore downed players", () => {
  const g = new Game([1, 2, 3], 42);
  g.step({});
  Object.assign(g.w.players[0], { x: coord(11), y: coord(35) });
  Object.assign(g.w.players[1], { x: coord(128), y: coord(75) });
  g.w.players[2].health = 0;
  const before = g.w.zombies.length;
  g.spawnBatch(g.w.spawning);
  const added = g.w.zombies.slice(before);
  assert.equal(added.length, 54);
  for (const z of added) {
    const d = distanceTo(z.x, z.y, g.w.players);
    assert.ok(d >= 26 && d <= 32);
  }
  assert.ok(added.some((z) => z.x < 45));
  assert.ok(added.some((z) => z.x > 90));
});

test("four players in separate quarters get edge spawns until they regroup", () => {
  const g = new Game([1, 2, 3, 4], 42);
  const camp = g.w.players.map(({ x, y }) => ({ x, y }));
  for (const [k, p] of g.w.players.entries()) {
    p.x = coord(k % 2 ? 126 : 42);
    p.y = coord(k < 2 ? 30 : 90);
  }
  g.w.wave = 1;
  g.startWave();
  const first = g.w.zombies.length;
  assert.equal(first, 80);
  for (const z of g.w.zombies) assert.ok(isEntrance(z.x, z.y));
  for (const [k, p] of g.w.players.entries()) Object.assign(p, camp[k]);
  g.spawnBatch(g.w.spawning);
  assert.equal(g.w.zombies.length, 152);
  for (const z of g.w.zombies.slice(first)) {
    const d = distanceTo(z.x, z.y, g.w.players);
    assert.ok(d >= 26 && d <= 32);
  }
});

test("evenly distributed players send the horde to the outside, including the Colossus", () => {
  const g = new Game([1, 2, 3, 4, 5, 6], 42);
  for (const [n, p] of g.w.players.entries()) {
    const x = 28 + (n % 3) * 56,
      y = n < 3 ? 30 : 90;
    assert.ok(!terrain[idx(x, y)]);
    Object.assign(p, { x: coord(x), y: coord(y) });
  }
  g.w.wave = 10;
  g.startWave();
  assert.equal(g.w.zombies.length, 336);
  assert.equal(g.w.zombies[0].kind, COLOSSUS);
  for (const z of g.w.zombies) {
    const step = z.kind === COLOSSUS ? 2 : 1;
    assert.ok(z.x === step || z.y === step || z.x === COLS - 2 * step || z.y === ROWS - 2 * step);
    assert.ok(distanceTo(z.x, z.y, g.w.players) >= 10);
  }
});

test("a Colossus starts with its full two-by-two footprint clear of the team and other spawns", () => {
  for (let seed = 0; seed < 28; seed++) {
    const game = new Game([1], seed * 101);
    game.w.wave = 10;
    game.startWave();
    const z = game.w.zombies.find((z) => z.kind === COLOSSUS);
    const d = Math.min(
      ...[0, 1].flatMap((a) => [0, 1].map((b) => distanceTo(z.x + a, z.y + b, game.w.players))),
    );
    assert.ok(d >= 26 && d <= 32);
    assert.ok(canFitGiant(idx(z.x, z.y), (i) => game.crowd[i] === z.id && !terrain[i]));
  }
});

test("the outside lane stays open for zombies and a wall can go one tile inside", () => {
  const g = new Game();
  const p = g.w.players[0];
  const before = p.barricades;
  for (let y = 1; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) if (isEntrance(x, y)) assert.equal(g.canPlace(x, y), false);
  Object.assign(p, { x: coord(CX), y: coord(4) });
  const build = { ...idle(), action: 1, ay: coord(1) - p.y };
  assert.equal(g.construct(p, build), "Keep the map edge clear");
  assert.equal(p.barricades, before);
  assert.equal(g.construct(p, { ...build, ay: coord(2) - p.y }), undefined);
  assert.equal(p.barricades, before - 1);
  assert.ok(g.barriers[idx(CX, 2)]);
});

test("a blocked approach and perimeter wait for space without losing a recovered spawn", () => {
  const g = new Game([1], 42);
  Object.assign(g.w, { wave: 3, spawning: 2, pendingSpawns: [[3, 2]] });
  g.crowd.fill(-1);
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

test("a Walker takes ordinary steps from its new starting distance", () => {
  const g = new Game([1], 42);
  g.step({});
  const z = g.w.zombies[0];
  const initial = z.delay;
  for (let n = 0; n < initial + 20 * 15; n++) {
    const x = z.x,
      y = z.y;
    g.step({});
    if (n + 1 >= initial && (n + 1 - initial) % 20 === 0)
      assert.equal(Math.max(Math.abs(z.x - x), Math.abs(z.y - y)), 1);
    else assert.deepEqual([z.x, z.y], [x, y]);
  }
});
