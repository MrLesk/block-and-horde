import { test } from "node:test";
import assert from "node:assert/strict";
import * as game from "../src/game.ts";
import { InputBuffer } from "../src/input-buffer.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";

const { Game, S, H, W, COLS, GRENADE, LAUNCHER, SNIPER, BARRICADE, BLAST_WALL, idle, equipment } = game;
const fire = { ...idle(), slot: LAUNCHER, fire: 1, ax: 10 * S };
function setup(wave = 16) {
  const g = new Game([1, 2]);
  for (const wall of [...g.w.walls]) g.remove(wall);
  Object.assign(g.w, { wave, spawning: 20, countdown: 9999 });
  const [p, ally] = g.w.players;
  p.inv = ally.inv = 0;
  return { g, w: g.w, p, ally };
}
function advance(g, ticks) {
  for (let i = 0; i < ticks; i++) g.step({});
}

test("Fight 9 unlocks only after the two Colossi on wave 15, with a personal six-round drum", () => {
  assert.equal(equipment[LAUNCHER]?.name, "Grenade Launcher");
  assert.equal(game.toolbar[8], LAUNCHER);
  const { g, w, p, ally } = setup(15);
  g.step({ 1: fire, 2: { ...fire, fire: 2 } });
  assert.equal(p.slot, game.PISTOL);
  assert.equal(ally.slot, game.PISTOL);
  assert.equal(w.grenades.length, 0);
  w.spawning = 0;
  g.step({});
  assert.equal(w.wave, 16);
  g.step({ 1: fire });
  assert.equal(p.slot, LAUNCHER);
  assert.equal(p.drum, 5);
  assert.equal(ally.drum, 6);
  assert.equal(p.grenades, equipment[GRENADE].capacity);
  assert.equal(w.grenades[0].kind, LAUNCHER);
  assert.equal(w.rockets.length, 0);
});

test("holding fire sweeps six separate landing points, then steps down without spending sniper ammo", () => {
  for (const rapid of [0, 120]) {
    const { p, w, g } = setup();
    p.rapid = rapid;
    const spacing = equipment[LAUNCHER].manual / (rapid ? 2 : 1);
    const shots = [], hits = [];
    for (let t = 0; t < 60; t++) {
      g.step({ 1: { ...fire, ay: (Math.floor(t / spacing) - 2) * S } });
      for (const e of g.events) {
        if (e.type === "fire") shots.push([t, e.tx, e.ty]);
        if (e.type === "burst") hits.push([t, e.x, e.y]);
      }
    }
    const expected = Array.from({ length: 6 }, (_, i) => [i * spacing, p.x + fire.ax, p.y + (i - 2) * S]);
    assert.deepEqual(shots, expected);
    assert.deepEqual(hits, expected.map(([t, x, y]) => [t + equipment[LAUNCHER].flight, x, y]));
    assert.equal(p.slot, SNIPER);
    assert.equal(p.gun, SNIPER);
    assert.equal(p.rounds, equipment[SNIPER].capacity);
    assert.equal(p.drum, 0);
    assert.equal(w.grenades.length, 0);
  }
});

test("a launched round clears solid cover and earlier hand throws, then lands exactly on the marker", () => {
  const { g, p, w } = setup();
  const wall = game.terrain.findIndex((v, i) => v && i % COLS > 6 && i % COLS < COLS - 6 && !game.terrain[i-1]);
  p.x = game.coord((wall % COLS) - 1);
  p.y = game.coord(Math.floor(wall / COLS));
  const ax = 6 * S;
  g.step({ 1: { ...idle(), action: 3, ax: -4 * S } });
  g.step({ 1: { ...fire, ax } });
  assert.deepEqual(w.grenades.map((b) => b.kind), [LAUNCHER, GRENADE]);
  const [round, thrown] = w.grenades;
  assert.equal(round.tx, p.x + ax);
  assert.equal(round.ty, p.y);
  assert.equal(round.end, w.tick + equipment[LAUNCHER].flight);
  advance(g, round.end - w.tick - 1);
  assert.equal(w.grenades.length, 2);
  g.step({});
  assert.equal(w.grenades[0], thrown);
  const blast = g.events.find((e) => e.type === "burst");
  assert.deepEqual([blast.x, blast.y, blast.radius], [round.tx, round.ty, 4 * S]);
  advance(g, thrown.end - w.tick);
  assert.equal(g.events.find((e) => e.type === "burst").radius, equipment[GRENADE].radius);
});

test("a launcher blast hits armored zombies through the radius, ignites traps and follows friendly fire", () => {
  for (const friendlyFire of [true, false]) {
    const { g, w, p, ally } = setup();
    w.friendlyFire = friendlyFire;
    const x = game.grid(p.x) + 10, y = game.grid(p.y);
    ally.x = game.coord(x);
    ally.y = game.coord(y);
    g.place(x, y - 1, BARRICADE);
    g.place(x, y + 1, BLAST_WALL);
    for (const dx of [2, 4, 5]) {
      g.spawnAt(x + dx + y * COLS, w.nextId++, w.spawned++, 3);
      w.zombies.at(-1).delay = 150;
    }
    g.step({ 1: fire });
    advance(g, equipment[LAUNCHER].flight);
    assert.equal(ally.health, friendlyFire ? 40 : 100);
    assert.equal(w.walls[0].hp, friendlyFire ? 120 : 360);
    assert.ok(w.walls[1].fuse > w.tick);
    assert.equal(p.kills, 2);
    assert.deepEqual(w.zombies.map((z) => z.x), [x + 5]);
  }
});

test("auto-fire needs a target, a missed packet cannot repeat a release, and crates stay personal", () => {
  const { g, p, w, ally } = setup();
  const auto = { ...fire, fire: 2 };
  g.step({ 1: auto });
  assert.equal(p.drum, 6);
  const x = game.grid(p.x) + 5, y = game.grid(p.y);
  g.spawnAt(x + y * COLS, w.nextId++, w.spawned++, 3);
  g.step({ 1: auto });
  assert.equal(w.grenades[0].tx, game.coord(x));
  const q = new InputBuffer();
  q.push({ ...fire, dx: 1 }, 1);
  assert.equal(q.take(1).fire, 1);
  const held = q.take(2);
  assert.equal(held.fire, 0);
  assert.equal(held.dx, 1);
  ally.drum = p.drum = 0;
  g.pickup(p, p.x, p.y);
  assert.equal(p.drum, 2);
  assert.equal(ally.drum, 0);
  p.drum = 5;
  g.pickup(p, p.x, p.y);
  assert.equal(p.drum, 6);
});

test("the visible launcher marker respects range and the map edges", () => {
  const { p, w, g } = setup();
  const far = { ...fire, ax: 1900 };
  const landing = game.grenadeTarget(p, far, LAUNCHER);
  assert.equal(landing.x, p.x + equipment[LAUNCHER].range);
  g.step({ 1: far });
  assert.equal(w.grenades[0].tx, landing.x);
  const edge = game.grenadeTarget({ ...p, x: W - S, y: H - S }, { ax: 100, ay: 100 }, LAUNCHER);
  assert.deepEqual(edge, { x: W - S - 1, y: H - S - 1 });
});

test("a save distinguishes launched and thrown grenades, including in checksums and validation", () => {
  const { w, p, g } = setup();
  g.step({ 1: fire });
  assert.deepEqual(unpackWorld(packWorld(w)), w);
  const checksum = game.checkpointHash(w);
  p.drum--;
  assert.notEqual(game.checkpointHash(w), checksum);
  p.drum++;
  w.grenades[0].kind = GRENADE;
  assert.notEqual(game.checkpointHash(w), checksum);
  w.grenades[0].kind = SNIPER;
  assert.equal(unpackWorld(packWorld(w)), undefined);
});
