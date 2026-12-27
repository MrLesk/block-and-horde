import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  HZ,
  coord,
  terrain,
  CX,
  CY,
  COLS,
  ROWS,
  variants,
  zombieKind,
  PISTOL,
  GRENADE,
  BARRICADE,
  FORTIFIED,
  SPIKES,
  BLAST_WALL,
  idle,
  waveBudget,
} from "../src/game.ts";
import {
  BLOATER,
  COLOSSUS,
  LASHER,
  ColossusPath,
  canFitGiant,
  wideCells,
  colossiPerWave,
} from "../src/infected.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";
import { assign, Directory, partition, MAX_REGIONS } from "../src/regions/layout.ts";
import { splitWorld } from "../src/regions/state.ts";
import { fold } from "../src/regions/recovery.ts";

function arena(n = 1) {
  const g = new Game(
    Array.from({ length: n }, (_, i) => i + 1),
    854,
  );
  for (const wall of [...g.w.walls]) g.remove(wall);
  Object.assign(g.w, { wave: 10, intermission: 0 });
  for (const p of g.w.players) Object.assign(p, { inv: 0, x: coord(42), y: coord(30) });
  return g;
}
function spawn(g, x, y, kind = 0) {
  g.w.spawning++;
  g.spawnAt(x + y * COLS, g.w.nextId++, g.w.spawned++, kind);
  const z = g.w.zombies.at(-1);
  z.delay = 1;
  return z;
}
test("a Colossus is one rare spawn for the whole arena, growing by one every five waves", () => {
  for (const [wave, count] of [
    [9, 0],
    [10, 1],
    [14, 1],
    [15, 2],
    [19, 2],
    [20, 3],
    [30, 5],
    [50, 9],
  ]) {
    assert.equal(colossiPerWave(wave), count);
    const max = waveBudget(wave, 6);
    let actual = 0;
    for (let i = 0; i < max; i++) if (zombieKind(wave, i) === COLOSSUS) actual++;
    assert.equal(actual, count);
    const g = arena(6);
    g.w.wave = wave;
    g.startWave();
    g.spawnBatch(Math.max(0, 1 + (count - 1) * 64 - g.w.spawned));
    const giants = g.w.zombies.filter((z) => z.kind === COLOSSUS);
    assert.equal(giants.length, count);
    for (const z of giants) {
      assert.ok(canFitGiant(z.x + z.y * COLS, (i) => g.crowd[i] === z.id && !terrain[i] && !g.barriers[i]));
      for (const i of wideCells)
        assert.ok(Math.max(Math.abs(z.x + (i % COLS) - 42), Math.abs(z.y + Math.floor(i / COLS) - 30)) >= 10);
    }
  }
});

test("giant pathfinding can reach every walkable player tile, even narrow alleys", () => {
  const g = arena(),
    route = new ColossusPath(terrain),
    p = g.w.players[0];
  const z = spawn(g, 2, 2, COLOSSUS);
  for (let y = 1; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) {
      if (terrain[y * COLS + x]) continue;
      p.x = coord(x);
      p.y = coord(y);
      const { step, target } = route.route(z, [p], g.crowd);
      assert.ok(target === p || (step !== undefined && canFitGiant(step, (i) => !terrain[i])), x + "," + y);
    }
});

test("a giant smashes only the first two blocks and occupies all four cells after the breach", () => {
  const g = arena(),
    z = spawn(g, 48, 30, COLOSSUS);
  for (const x of [46, 47]) for (const y of [30, 31]) g.place(x, y);
  const hd = g.w.walls[0].hp;
  for (let attack = 1; attack <= 6; attack++) {
    z.delay = 1;
    g.step({});
    assert.equal(z.x, 48);
    for (const w of g.w.walls) {
      const hits = w.x === 47 ? attack : Math.max(0, attack - 3);
      assert.equal(w.hp, hd - hits * variants[COLOSSUS].force);
    }
    if (attack === 3)
      assert.deepEqual(
        g.w.walls.map((b) => b.x),
        [46, 46],
      );
  }
  assert.equal(g.w.walls.length, 0);
  z.delay = 1;
  g.step({});
  assert.equal(z.x, 46);
  for (const off of wideCells) {
    const i = 46 + 30 * COLS + off;
    assert.equal(g.crowd[i + 2], 0);
    assert.equal(g.crowd[i], z.id);
    assert.equal(g.canPlace(i % COLS, Math.floor(i / COLS)), false);
  }
  const snapshot = packWorld(g.w);
  const copy = new Game([], 0, unpackWorld(snapshot));
  assert.deepEqual(copy.crowd, g.crowd);
  snapshot.zombies[0][2]++;
  assert.equal(unpackWorld(snapshot), undefined);
  g.damageZombie(z, z.hp, g.w.players[0]);
  assert.equal(g.w.kills, 1);
  assert.equal(g.crowd.some(Boolean), false);
  assert.equal(g.w.crates.length, 1);
});

test("either half of a giant takes a hit and the combat index never counts one target four times", () => {
  const g = arena(8),
    p = g.w.players[0],
    z = spawn(g, 46, 30, COLOSSUS);
  for (let y = 2; y < 18 && g.w.zombies.length < 70; y++)
    for (let x = 2; x < 24 && g.w.zombies.length < 70; x++) if (!terrain[y * COLS + x]) spawn(g, x, y);
  g.indexCombat();
  assert.equal(g.indexed, true);
  for (const y of [30, 31]) {
    p.y = coord(y);
    p.cool = 0;
    const before = z.hp;
    g.fire(p, { ...idle(), fire: 1, slot: PISTOL, ax: 100 });
    assert.equal(z.hp, before - 1);
  }
  const before = z.hp;
  g.explode({ who: 1, tx: coord(z.x), ty: coord(z.y) }, GRENADE);
  assert.equal(g.events.filter((e) => e.type === "hit" && e.burst).length, 1);
  assert.ok(z.hp < before);
});

test("a Lasher reaches over one row of any player defenses without hitting the blocks", () => {
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    for (const kind of [BARRICADE, FORTIFIED, SPIKES, BLAST_WALL]) {
      for (const depth of [0, 1, 2]) {
        const g = arena(),
          p = g.w.players[0];
        const z = spawn(g, 42 + 3 * dx, 30 + 3 * dy, LASHER);
        for (let i = 1; i <= depth; i++) g.place(42 + dx * i, 30 + dy * i, kind, 1);
        const unstruck = structuredClone(g.w.walls);
        g.step({});
        assert.equal(p.health, depth === 2 ? 100 : 88);
        const hits = g.events.filter((e) => e.type === "ouch");
        assert.equal(hits.length, depth === 2 ? 0 : 1);
        if (depth < 2) {
          assert.deepEqual(g.w.walls, unstruck);
          assert.equal(z.hp, variants[LASHER].hp);
          assert.deepEqual([hits[0].tx, hits[0].ty, hits[0].kind], [coord(z.x), coord(z.y), LASHER]);
        }
      }
    }
  }
});

test("angled lashes can clear adjacent blocks in a row but cannot cut across two rows", () => {
  function check(dx, dy, damage, ...walls) {
    const g = arena();
    spawn(g, 42 + dx, 30 + dy, LASHER);
    for (const [x, y] of walls) g.place(42 + x, 30 + y);
    g.step({});
    assert.equal(g.w.players[0].health, 100 - damage, JSON.stringify(walls));
  }
  check(2, 1, 12, [1, 0], [1, 1]);
  check(1, 2, 12, [0, 1], [1, 1]);
  check(2, 2, 12, [1, 0], [1, 1], [1, 2]);
  check(2, 2, 12, [0, 1], [1, 1], [2, 1]);
  check(2, 2, 0, [1, 0], [1, 2], [0, 1], [2, 1]);
  check(2, 2, 0, [1, 0], [1, 1], [0, 1]);
  check(4, 0, 0, [1, 0]);
});

test("a Lasher still respects fixed scenery, immunity, its three-tile range and normal attack timing", () => {
  const g = arena(),
    p = g.w.players[0];
  const z = spawn(g, 45, 30, LASHER);
  g.place(43, 30);
  p.inv = 1;
  assert.equal(g.lash(z, [p]), false);
  p.inv = 0;
  p.x--;
  assert.equal(g.lash(z, [p]), false);
  p.x++;
  // The corner of the barrels touches the diagonal between
  // two open tiles. Even one piece of scenery blocks the lash.
  assert.equal(terrain[CX + 11 + (CY - 9) * COLS], 1);
  assert.equal(g.canLash(CX + 10, CY - 9, { x: coord(CX + 11), y: coord(CY - 10) }), false);
  assert.equal(g.canLash(CX + 10, CY - 9, { x: coord(CX + 13), y: coord(CY - 9) }), false);
  g.step({});
  assert.equal(p.health, 88);
  assert.equal(z.delay, variants[LASHER].stepTicks);
  for (let n = 1; n < variants[LASHER].stepTicks; n++) g.step({});
  assert.equal(p.health, 88);
  g.step({});
  assert.equal(p.health, 76);
});

test("a blocked target cannot use up the Lasher's one row for another player", () => {
  const g = arena(2),
    [p, other] = g.w.players;
  spawn(g, 45, 30, LASHER);
  g.place(43, 30);
  g.place(44, 30);
  other.x = coord(45);
  other.y = coord(33);
  g.place(45, 31);
  g.step({});
  assert.deepEqual([p.health, other.health], [100, 88]);
  assert.equal(g.events.filter((e) => e.type === "ouch").length, 1);
});

test("a Bloater chain hits nearby players once, credits each kill and spares walls with friendly fire off", () => {
  const g = arena(2);
  const first = spawn(g, 43, 30, BLOATER);
  spawn(g, 46, 30, BLOATER);
  spawn(g, 49, 30);
  spawn(g, 53, 30);
  g.place(44, 30);
  const health = g.w.walls[0].hp;
  g.damageZombie(first, 3, g.w.players[1]);
  g.resolveExplosives();
  assert.deepEqual(
    g.w.players.map((p) => [p.health, p.kills]),
    [
      [70, 0],
      [70, 3],
    ],
  );
  assert.equal(g.w.walls[0].hp, health);
  assert.equal(g.w.kills, 3);
  assert.equal(g.events.filter((e) => e.type === "burst").length, 2);
  assert.equal(g.crowd.filter(Boolean).length, 1);
  assert.equal(g.w.zombies[3].hp, 1);
});

test("a Bloater burst hurts its shooter and nearby teammates up to three tiles in either mode", () => {
  for (const friendlyFire of [false, true]) {
    const g = arena(6);
    g.w.friendlyFire = friendlyFire;
    const [shooter, edge, outside, protectedPlayer, low, down] = g.w.players;
    const z = spawn(g, 43, 30, BLOATER);
    edge.x = coord(46);
    outside.x = edge.x + 1;
    protectedPlayer.inv = 1;
    low.health = 30;
    down.health = 0;
    g.place(44, 30, BARRICADE, shooter.id);
    g.damageZombie(z, z.hp, shooter);
    g.resolveExplosives();
    assert.deepEqual(
      g.w.players.map((p) => p.health),
      [70, 70, 100, 100, 0, 0],
    );
    assert.deepEqual(
      g.events.filter((e) => e.type === "down").map((e) => e.who),
      [low.id],
    );
    assert.equal(g.events.filter((e) => e.type === "ouch").length, 2);
    assert.equal(g.w.walls[0].hp, friendlyFire ? 240 : 360);
    assert.equal(shooter.kills, 1);
    assert.equal(g.w.kills, 1);
  }
});

test("one chain of nearby Bloaters damages each player only once", () => {
  const g = arena();
  const first = spawn(g, 43, 30, BLOATER);
  spawn(g, 43, 31, BLOATER);
  spawn(g, 42, 31, BLOATER);
  g.damageZombie(first, 3, g.w.players[0]);
  g.resolveExplosives();
  assert.equal(g.w.kills, 3);
  assert.equal(g.w.players[0].health, 70);
  assert.equal(g.events.filter((e) => e.type === "ouch").length, 1);
});

test("the pending wave survives areas spending tickets out of order, a snapshot and a second split", () => {
  const g = arena(6),
    w = g.w;
  for (const p of w.players) Object.assign(p, { x: coord(CX - (p.id % 2)), y: coord(CY) });
  w.wave = 15;
  w.spawning = 300;
  const d = new Directory(assign(w, 456, [2, 3, 4, 5, 6], 2));
  const parts = splitWorld(w, d);
  const ticket = parts[1].m.ids[0];
  // Spend a later range while the first area still has the wave's opening ticket.
  const n = Math.min(80, ticket[2] - 1);
  assert.ok(n > 64);
  ticket[0] += n;
  ticket[1] += n;
  ticket[2] -= n;
  parts[1].w.spawning -= n;
  parts[1].w.kills += n;
  const restored = fold(
    d,
    parts,
    w.players.map((p) => p.id),
  );
  assert.ok(restored.pendingSpawns);
  const again = unpackWorld(packWorld(restored));
  assert.deepEqual(again, restored);
  const list = (parts) =>
    parts
      .flatMap((part) => part.m.ids.flatMap(([, a, n]) => Array.from({ length: n }, (_, i) => a + i)))
      .sort((a, b) => a - b);
  assert.deepEqual(list(splitWorld(again, d)), list(parts));
  const solo = new Game([], 0, again);
  solo.spawnBatch(again.spawning);
  assert.equal(solo.w.zombies.filter((z) => z.kind === COLOSSUS).length, 2);
  assert.equal(solo.w.pendingSpawns, undefined);
  for (const pendingSpawns of [
    [[0, 0]],
    [
      [1, 2],
      [2, 3],
    ],
    [[88, -1]],
    [[1, 1000]],
    [[299, 3]],
  ]) {
    assert.equal(unpackWorld({ ...packWorld(restored), pendingSpawns }), undefined);
  }
});

test("all possible production area counts keep every giant on one side of a cut", () => {
  const g = arena(40);
  for (let n = 1; n <= MAX_REGIONS; n++) {
    for (const r of partition(g.w, n))
      assert.ok([r.left, r.right, r.top, r.bottom].every((v) => v % 2 === 0));
  }
});

test("the Colossus gets through a full wave without losing or duplicating smaller zombies", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const g = new Game([1], seed),
      p = g.w.players[0];
    g.w.wave = 10;
    g.startWave();
    p.inv = 10000;
    const giant = g.w.zombies.find((z) => z.kind === COLOSSUS);
    for (let i = 0; i < 150 * HZ && Math.max(Math.abs(giant.x - CX), Math.abs(giant.y - CY)) > 2; i++)
      g.step({});
    assert.ok(Math.max(Math.abs(giant.x - CX), Math.abs(giant.y - CY)) <= 2);
    assert.equal(g.w.zombies.length, waveBudget(10, 1));
    assert.equal(g.crowd.filter(Boolean).length, g.w.zombies.length + 3);
    for (const z of g.w.zombies) assert.equal(g.crowd[z.x + z.y * COLS], z.id);
  }
});
