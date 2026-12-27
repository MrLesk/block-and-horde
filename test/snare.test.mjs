import test from "node:test";
import assert from "node:assert/strict";
import {
  Game, CX, CY, COLS, HZ, S, PISTOL, GRENADE, SNARE, TURRET, BARRICADE,
  checksum, coord, equipment, idle, wallCell, variants,
} from "../src/game.ts";
import { COLOSSUS, LASHER } from "../src/infected.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";

const place = { ...idle(), slot: SNARE, ax: 3 * S, action: 1 };
const duration = 30 * HZ;
function arena() {
  const g = new Game();
  for (const wall of [...g.w.walls]) g.remove(wall);
  Object.assign(g.w, { wave: 1, spawning: 1, countdown: 9999 });
  const [p] = g.w.players;
  p.inv = 0;
  assert.equal(g.construct(p, place), undefined);
  const [trap] = g.w.walls;
  return { g, p, trap };
}
function spawn(g, x, y = CY, kind = 0) {
  g.w.spawning++;
  g.spawnAt(x + y * COLS, g.w.nextId++, g.w.spawned++, kind);
  const z = g.w.zombies.at(-1);
  z.delay = 1;
  return z;
}
function advance(g, n) {
  for (let i = 0; i < n; i++) g.step({});
}

test("a snare stays intact while empty, allows walking, and reserves one building tile", () => {
  const { g, p, trap } = arena();
  assert.equal(p.snares, equipment[SNARE].capacity - 1);
  assert.equal(g.structureAt(wallCell(trap)), trap);
  assert.equal(g.canPlace(trap.x, trap.y), false);
  assert.equal(g.construct(p, { ...place, slot: BARRICADE }), "Already repaired");
  advance(g, duration + 1);
  for (let n = 0; n < 16; n++) g.step({ 1: { ...idle(), dx: 1 } });
  assert.ok(p.x > coord(trap.x));
  assert.equal(trap.hp, duration);
  assert.equal(p.health, 100);
  assert.equal(g.construct(p, { ...place, action: 2, ax: coord(trap.x) - p.x }), undefined);
  assert.equal(g.w.walls.length, 0);
  assert.equal(p.snares, equipment[SNARE].capacity);
});

test("the first zombie steps onto the snare and survives exactly 30 seconds of wear", () => {
  const { g, p, trap } = arena();
  const z = spawn(g, CX + 4);
  g.step({});
  assert.equal(g.snareFor(z), trap);
  const x = z.x;
  p.x = coord(x - 1);
  advance(g, duration - 1);
  assert.deepEqual([z.x, z.y, z.hp, p.health, trap.hp], [x, CY, 1, 100, 1]);
  assert.equal(g.w.walls.length, 1);
  g.step({});
  assert.equal(g.w.walls.length, 0);
  assert.equal(g.structureAt(wallCell(trap)), undefined);
  assert.equal(g.events.filter((e) => e.type === "break").length, 1);
  assert.equal(g.w.kills, 0);
  advance(g, variants[z.kind].stepTicks);
  assert.ok(p.health < 100);
});

test("only one zombie is held, and occupied snares cannot be repaired or salvaged", () => {
  const { g, p, trap } = arena();
  const first = spawn(g, trap.x, trap.y, LASHER);
  const other = spawn(g, trap.x + 1);
  advance(g, 50);
  assert.equal(g.snareFor(first), trap);
  assert.equal(g.snareFor(other), undefined);
  assert.ok(other.x < trap.x, "a second zombie can walk around");
  assert.equal(trap.hp, duration - 50);
  assert.equal(p.health, 100, "even a Lasher in range cannot attack while trapped");
  for (const action of [1, 2]) assert.equal(g.construct(p, { ...place, action }), "Snare occupied");
  assert.equal(p.snares, equipment[SNARE].capacity - 1);
});

test("a nonlethal shot cannot knock the zombie out, and the killing shot destroys the snare once", () => {
  const { g, p, trap } = arena();
  const z = spawn(g, trap.x, trap.y, LASHER);
  g.shoot(p, PISTOL, 1, 0);
  assert.equal(z.hp, 1);
  assert.equal(g.snareFor(z), trap);
  advance(g, 9);
  assert.equal(trap.hp, duration - 9);
  g.shoot(p, PISTOL, 1, 0);
  assert.deepEqual([z.hp, p.kills, g.w.kills, g.w.walls.length], [0, 1, 1, 0]);
  assert.equal(g.crowd[wallCell(trap)], 0);
  assert.equal(g.structureAt(wallCell(trap)), undefined);
  assert.equal(g.w.crates.length, 1, "the first kill still drops a crate on the cleared tile");
  g.w.crates.length = 0;
  assert.equal(g.canPlace(trap.x, trap.y), true);
  assert.equal(g.events.filter((e) => e.type === "break").length, 1);
  assert.equal(p.snares, equipment[SNARE].capacity - 1, "the spent trap is not refunded");
});

test("grenades and automated turret kills also spend exactly the occupied snare", () => {
  for (const turret of [false, true]) {
    const { g, p, trap } = arena();
    spawn(g, trap.x, trap.y);
    g.place(trap.x, trap.y + 1, SNARE, 1);
    if (turret) {
      g.w.wave = 9;
      g.place(CX, CY + 1, TURRET, 1);
      advance(g, equipment[TURRET].interval);
    } else g.explode({ who: 1, tx: coord(trap.x), ty: coord(trap.y) }, GRENADE, true);
    assert.deepEqual([p.kills, g.w.kills], [1, 1]);
    assert.equal(g.structureAt(wallCell(trap)), undefined);
    assert.equal(g.structureAt(wallCell(trap) + COLS).hp, duration);
  }
});

test("a snare under any foot of a Colossus holds it without letting it displace a captive", () => {
  const { g, trap } = arena();
  const giant = spawn(g, trap.x - 1, trap.y, COLOSSUS);
  advance(g, 80);
  assert.equal(g.snareFor(giant), trap);
  assert.equal(trap.hp, duration - 80);
  g.damageZombie(giant, giant.hp, g.w.players[0]);
  assert.equal(g.w.walls.length, 0);
  g.place(CX + 4, CY, SNARE);
  spawn(g, CX + 4);
  assert.equal(g.displaced(CX + 4 + CY * COLS), undefined);
});

test("mid-capture snapshots preserve the remaining hold and the shooter's kill", () => {
  const { g, trap } = arena();
  spawn(g, trap.x, trap.y);
  advance(g, 127);
  const restored = new Game([], 0, unpackWorld(packWorld(g.w)));
  assert.equal(checksum(restored.w), checksum(g.w));
  assert.equal(restored.snareFor(restored.w.zombies[0]).hp, duration - 127);
  for (const game of [restored, g]) {
    game.step({ 1: { ...idle(), slot: PISTOL, fire: 2 } });
    assert.equal(game.w.walls.length, 0);
    assert.equal(game.w.players[0].kills, 1);
  }
  assert.equal(checksum(restored.w), checksum(g.w));
});
