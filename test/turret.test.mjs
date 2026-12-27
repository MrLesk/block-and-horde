import assert from "node:assert/strict";
import test from "node:test";
import {
  BARRICADE,
  COLS,
  CX,
  CY,
  Game,
  HZ,
  S,
  TURRET,
  UZI,
  WALL_HP,
  checksum,
  coord,
  equipment,
  idle,
  variants,
} from "../src/game.ts";
import { COLOSSUS, LASHER, occupy } from "../src/infected.ts";
import { charge } from "../src/charge.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";

const gun = equipment[TURRET];
const build = (x, y, slot = TURRET) => ({ ...idle(), ax: x * S, ay: y * S, slot, action: 1 });
function arena() {
  const game = new Game([1, 2]);
  for (const wall of [...game.w.walls]) game.remove(wall);
  Object.assign(game.w, { wave: gun.after + 1, spawning: 1, countdown: 9999 });
  return game;
}
function target(game, x, y, hp = 1, delay = 9999, kind = 0) {
  const z = {
    x,
    y,
    hp,
    delay,
    kind,
    id: game.w.nextId++,
    from: x + y * COLS,
    moved: -30,
    hit: 0,
  };
  game.w.zombies.push(z);
  occupy(game.crowd, z);
  return z;
}
function run(game, ticks) {
  const shots = [];
  for (let t = 0; t < ticks; t++) {
    game.step({});
    for (const e of game.events) if (e.type === "fire" && e.gun === TURRET) shots.push(e);
  }
  return shots;
}

test("only collecting a crate after clearing wave eight gives you a turret", () => {
  const g = arena(),
    [p, other] = g.w.players;
  assert.equal(gun.after, 8);
  assert.equal(gun.hp, 24);
  assert.equal(gun.capacity, 2);
  assert.deepEqual([p.turrets, other.turrets], [0, 0]);
  g.w.wave--;
  const c = build(2, 0);
  assert.equal(g.plan(p, c).error, "Still locked");
  g.step({ 1: c });
  assert.equal(g.w.walls.length, 0);
  g.pickup(p, p.x, p.y);
  assert.equal(p.turrets, 0);
  g.w.spawning = 0;
  g.step({});
  assert.equal(g.w.wave, 9);
  g.w.zombies = [];
  g.crowd.fill(0);
  g.w.countdown = 9999;
  assert.equal(p.turrets, 0);
  assert.match(g.plan(p, c).error, /gold crate/);
  g.step({ 1: c });
  assert.equal(g.w.walls.length, 0);
  g.w.crates.push({ x: p.x, y: p.y, end: g.w.tick + HZ });
  g.step({ 1: { ...idle(), dx: 1 } });
  assert.equal(g.w.crates.length, 0);
  assert.equal(g.events.find((e) => e.type === "pickup").msg, "+Turret");
  assert.deepEqual([p.turrets, other.turrets], [1, 0]);
  const before = checksum(g.w);
  p.turrets = 0;
  assert.notEqual(checksum(g.w), before);
  p.turrets = 1;
  g.step({ 1: c });
  assert.equal(g.w.walls[0].kind, TURRET);
  assert.deepEqual([p.built, p.turrets, p.barricades], [1, 0, equipment[BARRICADE].capacity]);
  assert.match(g.plan(p, build(3, 0)).error, /gold crate/);
  g.pickup(p, p.x, p.y);
  g.w.spawning = 0;
  g.step({});
  assert.equal(g.w.wave, 10);
  assert.deepEqual([p.turrets, other.turrets], [1, 0]);
  g.addPlayer(3);
  assert.equal(g.w.players[2].turrets, 0);
  g.pickup(p, p.x, p.y);
  g.pickup(p, p.x, p.y);
  assert.equal(p.turrets, 2);
  assert.doesNotMatch(g.events.at(-1).msg, /Turret/);
  assert.deepEqual(unpackWorld(packWorld(g.w)), g.w);
});

test("older saves without a turret count start with none, even late in a run", () => {
  const g = arena();
  delete g.w.players[0].turrets;
  const resumed = new Game([], 0, structuredClone(g.w));
  assert.equal(resumed.w.players[0].turrets, 0);
});

test("a turret shoots over the barricade without turning or spending the builder's gun", () => {
  const g = arena(),
    [p, other] = g.w.players;
  g.pickup(p, p.x, p.y);
  g.step({ 1: build(3, 0, BARRICADE) });
  g.step({ 1: build(2, 0) });
  g.step({ 1: { ...idle(), slot: UZI, ax: -1 } });
  const [cover, turret] = g.w.walls;
  const z = target(g, CX + 4, CY, 2, 1);
  const shots = run(g, HZ);
  assert.equal(shots.length, 2);
  for (const e of shots) {
    assert.deepEqual([e.who, e.x, e.y, e.tx, e.ty], [p.id, coord(turret.x), p.y, coord(z.x), p.y]);
  }
  assert.equal(z.hp, 0);
  assert.equal(g.w.zombies.length, 0);
  assert.deepEqual([p.kills, other.kills, g.w.kills, g.w.crates.length], [1, 0, 1, 1]);
  assert.deepEqual([p.slot, p.gun, p.ammo, p.cool, p.face], [UZI, UZI, equipment[UZI].capacity, 0, -1]);
  assert.ok(cover.hp < WALL_HP);
  assert.equal(turret.hp, gun.hp);
  assert.deepEqual(run(g, HZ), []);
});

test("turrets pick the nearest visible zombie in any direction with a stable tie break", () => {
  const g = arena(),
    [p] = g.w.players;
  g.pickup(p, p.x, p.y);
  g.build(p, build(2, 0));
  const x = CX + 2,
    reach = gun.range / S;
  const edge = target(g, x, CY - reach);
  const far = target(g, x + reach, CY + 1);
  const first = target(g, x - 3, CY);
  const second = target(g, x, CY + 3);
  g.w.zombies.reverse();
  assert.equal(run(g, gun.interval).length, 1);
  assert.deepEqual([first.hp, second.hp, edge.hp, far.hp], [0, 1, 1, 1]);
  run(g, 3 * gun.interval);
  assert.deepEqual([second.hp, edge.hp, far.hp], [0, 0, 1]);
});

test("solid scenery blocks a turret, and a visible target behind it in range is skipped", () => {
  const g = arena();
  // The truck occupies x = -6..-4, y = -16..-11 relative to camp.
  g.place(CX - 3, CY - 12, TURRET, 1);
  const hidden = target(g, CX - 7, CY - 12);
  const visible = target(g, CX + 2, CY - 12);
  assert.equal(run(g, HZ).length, 1);
  assert.deepEqual([hidden.hp, visible.hp], [1, 0]);
});

test("an exposed turret falls to a single Brute strike and stops shooting", () => {
  const g = arena(),
    [p] = g.w.players;
  g.pickup(p, p.x, p.y);
  g.build(p, build(2, 0));
  const brute = variants.findIndex((v) => v.name === "Brute");
  target(g, CX + 3, CY, variants[brute].hp, 1, brute);
  g.step({});
  assert.equal(g.w.walls.length, 0);
  assert.ok(g.events.some((e) => e.type === "break"));
  assert.deepEqual(run(g, 2 * HZ), []);
});

test("a closer turret draws zombies away from players until it breaks", () => {
  const g = arena();
  const z = target(g, CX + 4, CY, 10, 1, 2);
  g.place(CX + 6, CY, TURRET, 1);
  g.step({});
  assert.deepEqual([z.x, z.y], [CX + 5, CY]);
  run(g, variants[z.kind].stepTicks);
  assert.equal(g.w.walls.length, 0);
  run(g, variants[z.kind].stepTicks);
  assert.deepEqual([z.x, z.y], [CX + 4, CY]);
});

test("a zombie walks around the truck to reach a closer turret", () => {
  const g = arena();
  g.place(CX - 3, CY - 12, TURRET, 1);
  const z = target(g, CX - 7, CY - 12, 20, 1);
  const [turret] = g.w.walls;
  for (let turn = 0; turn < 10 && turret.hp === gun.hp; turn++) {
    z.delay = 1;
    g.step({});
    assert.equal(g.terrain[z.x + z.y * COLS], 0);
  }
  assert.equal(turret.hp, gun.hp - variants[z.kind].force);
});

test("the nearest living player wins ties and can draw a zombie back from a turret", () => {
  const g = arena();
  const [p, other] = g.w.players;
  const z = target(g, CX + 4, CY, 10, 1);
  g.place(CX + 7, CY, TURRET, 1);
  Object.assign(other, { x: coord(CX + 3), y: coord(CY), health: 0 });
  g.step({});
  assert.equal(z.x, CX + 5);
  Object.assign(p, { x: coord(CX + 3), inv: 0 });
  run(g, variants[z.kind].stepTicks);
  assert.equal(z.x, CX + 4);
  run(g, variants[z.kind].stepTicks);
  assert.equal(p.health, 100 - variants[z.kind].bite);
  assert.equal(g.w.walls[0].hp, gun.hp);
});

test("zombies compare actual distances, including diagonal contact and moving players", () => {
  const g = arena();
  const [p] = g.w.players;
  const z = target(g, CX + 1, CY + 1, 10, 1);
  p.inv = 0;
  g.place(CX + 2, CY + 1, TURRET, 1);
  g.step({});
  assert.equal(g.w.walls[0].hp, gun.hp - variants[z.kind].force);
  assert.equal(p.health, 100);
  p.x += 5;
  p.y += 5;
  run(g, variants[z.kind].stepTicks);
  assert.equal(p.health, 100 - variants[z.kind].bite);
});

test("a diagonal turret is attacked through the blocking wall first", () => {
  const g = arena();
  const z = target(g, CX + 4, CY, 10, 1);
  g.place(CX + 5, CY + 1, TURRET, 1);
  g.place(CX + 5, CY);
  const [turret, cover] = g.w.walls;
  cover.hp = variants[z.kind].force;
  g.step({});
  assert.deepEqual(g.w.walls, [turret]);
  assert.equal(turret.hp, gun.hp);
  run(g, variants[z.kind].stepTicks);
  assert.equal(turret.hp, gun.hp - variants[z.kind].force);
});

test("turret choices survive reordered saves and change after salvage", () => {
  const g = arena();
  target(g, CX + 5, CY, 10, 1);
  g.place(CX + 5, CY + 2, TURRET, 1);
  g.place(CX + 5, CY - 2, TURRET, 2);
  const saved = unpackWorld(packWorld(g.w));
  saved.walls.reverse();
  for (const game of [g, new Game([], 0, saved)]) {
    const [z] = game.w.zombies;
    game.step({});
    assert.deepEqual([z.x, z.y], [CX + 5, CY - 1]);
    game.remove(game.w.walls.find((w) => w.y < CY));
    run(game, variants[z.kind].stepTicks);
    assert.deepEqual([z.x, z.y], [CX + 5, CY]);
  }
});

test("a Lasher attacks a closer turret instead of lashing a player", () => {
  const g = arena();
  const [p] = g.w.players;
  p.inv = 0;
  target(g, CX + 3, CY, 10, 1, LASHER);
  g.place(CX + 5, CY, TURRET, 1);
  g.place(CX + 4, CY);
  g.step({});
  assert.equal(p.health, 100);
  assert.equal(g.w.walls[0].hp, gun.hp - variants[LASHER].force);
  assert.equal(g.w.walls[1].hp, WALL_HP);
});

test("a Colossus pursues and smashes a closer turret instead of charging a player", () => {
  const g = arena();
  g.w.players[0].inv = 0;
  const z = target(g, CX + 6, CY, 40, 1, COLOSSUS);
  z.from -= 2;
  g.place(CX + 10, CY, TURRET, 2);
  g.step({});
  assert.deepEqual([z.x, z.y, z.charge], [CX + 8, CY, undefined]);
  run(g, variants[COLOSSUS].stepTicks);
  assert.equal(g.w.walls.length, 0);
  assert.ok(g.events.some((e) => e.type === "slam"));
});

test("a Colossus commits to a charge at a turret even if a player then moves closer", () => {
  const g = arena();
  const [p, other] = g.w.players;
  Object.assign(p, { x: coord(CX - 9), inv: 0 });
  other.health = 0;
  const z = target(g, CX, CY, 40, 1, COLOSSUS);
  z.from -= 2;
  g.place(CX + 6, CY, TURRET, 1);
  g.step({});
  assert.deepEqual(z.charge, { phase: "windup", target: CX + 12 + CY * COLS });
  p.x = coord(CX - 2);
  run(g, charge.windup + charge.stride * charge.strides);
  assert.equal(g.w.walls.length, 0);
  assert.equal(p.health, 100);
  assert.equal(z.x, CX + 12);
});

test("turrets ignore allies in the line of fire and keep defending if the builder leaves", () => {
  const g = arena();
  const [builder, teammate] = g.w.players;
  g.w.friendlyFire = true;
  g.pickup(builder, builder.x, builder.y);
  g.build(builder, build(2, 0));
  Object.assign(teammate, { x: coord(CX + 3), y: coord(CY), inv: 0 });
  assert.deepEqual(run(g, HZ), []);
  target(g, CX + 5, CY);
  run(g, HZ);
  assert.deepEqual([teammate.health, builder.kills], [100, 1]);
  g.leave(builder.id);
  target(g, CX + 5, CY + 1);
  run(g, HZ);
  assert.deepEqual([teammate.health, teammate.kills, g.w.kills], [100, 0, 2]);
});

test("a change of wall order on recovery cannot change which turret earns a kill", () => {
  const g = arena();
  // These tiles have the same firing tick. A single target needs only one shot.
  g.place(CX + 3, CY + 1, TURRET, 1);
  g.place(CX, CY + 2, TURRET, 2);
  target(g, CX + 2, CY + 3);
  const saved = structuredClone(g.w);
  saved.walls.reverse();
  const restored = new Game([], 0, saved);
  const shots = run(g, HZ);
  assert.equal(shots.length, 1);
  assert.deepEqual(run(restored, HZ), shots);
  assert.deepEqual(restored.w.players, g.w.players);
});

test("a resumed turret keeps its cadence and never takes a shot while play is stopped", () => {
  const g = arena();
  const [p] = g.w.players;
  g.pickup(p, p.x, p.y);
  g.build(p, build(2, 0));
  target(g, CX + 5, CY, 10);
  g.w.intermission = 2 * HZ;
  assert.deepEqual(run(g, HZ), []);
  g.w.intermission = 0;
  run(g, 7);
  const resumed = new Game([], 0, unpackWorld(packWorld(g.w)));
  const shots = run(g, HZ);
  assert.equal(shots.length, 2);
  assert.deepEqual(run(resumed, HZ), shots);
  assert.deepEqual(resumed.w, g.w);
  g.w.over = true;
  assert.deepEqual(run(g, HZ), []);
});
