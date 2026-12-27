import test from "node:test";
import assert from "node:assert/strict";
import { Game, S, idle, checksum, CRATE_TICKS, REVIVE_TICKS, GRENADE, GORE, PISTOL } from "../src/game.ts";
import { charge, aimX, aimY } from "../src/charge.ts";
import { CX, CY, COLS } from "../src/grid.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";
import { mapTiles } from "../src/regions/minimap.ts";
import { playerRow, player, valid } from "../src/regions/scene.ts";

function fight(ids = [1]) {
  const g = new Game(ids, 193);
  Object.assign(g.w, { wave: 1, spawning: 1, countdown: 1000 });
  for (const p of g.w.players) p.inv = 0;
  return g;
}

function collect(g, p) {
  g.w.crates.push({ x: p.x + S, y: p.y, end: g.w.tick + CRATE_TICKS });
  g.step({ [p.id]: { ...idle(), dx: 1 } });
  assert.equal(g.w.crates.length, 0);
  return g.events.find((e) => e.type === "pickup");
}

test("personal crate milestones equip and repair armor without sharing it or changing drop rolls", () => {
  const g = fight([1, 2]);
  const [runner, friend] = g.w.players;
  friend.ammo = 0;
  const seed = g.w.seed;
  assert.equal(runner.armor, undefined);
  for (const [i, points] of [10, 10, 20, 20, 20, 30, 30].entries()) {
    const event = collect(g, runner);
    assert.equal(runner.looted, i + 1);
    assert.equal(runner.armor, points);
    assert.equal(runner.health, 100);
    assert.equal(friend.armor, undefined);
    assert.equal(friend.ammo, 4 * (i + 1));
    assert.equal(g.w.seed, seed);
    assert.equal(event.who, runner.id);
    assert.equal(event.armor, [1, 3, 6].includes(i + 1) ? "upgrade" : "repair");
    g.takeBite(runner, 8, runner.x + S, runner.y);
    assert.equal(runner.armor, points - 8);
    runner.inv = 0;
  }
  collect(g, runner);
  const full = collect(g, runner);
  assert.equal(full.armor, undefined);
  assert.equal(full.msg, "Supplies full");
  assert.equal(g.addPlayer(3), true);
  assert.equal(g.w.players[2].armor, undefined);
  assert.equal(g.w.players[2].looted, 0);
});

test("armor takes damage first, respects the hit timer and spills only excess into health", () => {
  const g = fight([1, 2]);
  const [p, ally] = g.w.players;
  collect(g, p);
  g.takeBite(p, 8, p.x + S, p.y);
  assert.equal(g.events.at(-1).armor, "block");
  assert.deepEqual([p.armor, p.health, p.inv], [2, 100, 18]);
  const blast = { who: ally.id, tx: p.x, ty: p.y };
  g.explode(blast, GORE);
  assert.equal(p.armor, 2);
  p.inv = 0;
  g.explode(blast, GRENADE);
  assert.equal(p.armor, 2, "friendly fire disabled");
  g.w.friendlyFire = true;
  g.explode(blast, GRENADE);
  assert.deepEqual([p.armor, p.health], [0, 72]);
  assert.equal(g.events.find((e) => e.who === p.id && e.armor === "break")?.type, "ouch");
  p.inv = 0;
  g.explode(blast, GORE);
  assert.equal(p.health, 42);
  collect(g, p);
  assert.deepEqual([p.health, p.armor], [67, 10], "health and armor refill independently");
  p.inv = 0;
  g.impact(p, ally, PISTOL, 1, 0);
  assert.deepEqual([p.armor, p.health, p.inv], [0, 67, 9]);
  assert.equal(g.events.at(-1).armor, "depleted");
});

test("even a fully absorbed bite interrupts a rescue at full health", () => {
  const g = fight([1, 2]);
  const [a, b] = g.w.players;
  collect(g, a);
  Object.assign(b, { x: a.x, y: a.y, health: 0 });
  for (let i = 0; i < REVIVE_TICKS - 1; i++) g.step({});
  assert.equal(b.revive, REVIVE_TICKS - 1);
  g.takeBite(a, 10, a.x + S, a.y);
  assert.equal(a.health, 100);
  assert.equal(a.armor, 0);
  g.step({});
  assert.deepEqual([b.health, b.revive], [0, 0]);
});

test("a Colossus charges through armor and counts a recent blocked bite once", () => {
  const g = fight();
  const p = g.w.players[0];
  for (let i = 0; i < 6; i++) collect(g, p);
  const at = CX + CY * COLS;
  Object.assign(p, { x: aimX(at), y: aimY(at) });
  g.takeBite(p, 10, p.x + S, p.y);
  assert.equal(p.armor, 20);
  g.groundHit(at, 52);
  assert.deepEqual([p.armor, p.health], [0, 130 - charge.damage]);
  assert.equal(p.knockback.by, 52);
  assert.equal(g.events.at(-1).armor, "break");
});

test("armor level survives waves and revives, only collecting a crate restores points", () => {
  const g = fight([1, 2]);
  const [p, friend] = g.w.players;
  for (let i = 0; i < 3; i++) collect(g, p);
  g.takeBite(p, 12, p.x, p.y + S);
  g.w.spawning = 0;
  g.step({});
  assert.equal(g.w.wave, 2);
  assert.equal(p.armor, 8);
  p.inv = 0;
  g.takeBite(p, 108, p.x + S, p.y);
  assert.deepEqual([p.health, p.armor], [0, 0]);
  assert.equal(g.events.at(-1).type, "down");
  Object.assign(friend, { x: p.x, y: p.y });
  for (let i = 0; i < REVIVE_TICKS; i++) g.step({});
  assert.deepEqual([p.health, p.armor, p.looted], [60, 0, 3]);
  collect(g, p);
  assert.equal(p.armor, 20);
});

test("armor survives saves and transfers, affects the checksum and cannot exceed its level", () => {
  const g = fight();
  const p = g.w.players[0];
  for (let i = 0; i < 3; i++) collect(g, p);
  g.takeBite(p, 8, p.x + S, p.y);
  const hash = checksum(g.w);
  p.armor--;
  assert.notEqual(checksum(g.w), hash);
  assert.deepEqual(unpackWorld(JSON.parse(JSON.stringify(packWorld(g.w)))), g.w);
  const row = playerRow(p, g.w.tick);
  valid(p.id * 8, row);
  const map = mapTiles(new Map([[0, new Map([[p.id * 8, row]])]]));
  assert.equal(map.team.get(p.id).health, 100, "armor is separate from the health on the team map");
  assert.deepEqual(player(p.id, row, g.w.tick), p);
  for (const invalid of [
    { armor: -1 }, { armor: 0.5 }, { armor: 21 }, { armor: 31 },
    { armor: 1, health: 0 }, { armor: 0, health: 129 }, { armor: 0, looted: 0 },
  ]) {
    Object.assign(p, { looted: 3, health: 100 }, invalid);
    assert.equal(unpackWorld(packWorld(g.w)), undefined);
    assert.throws(() => valid(p.id * 8, playerRow(p, g.w.tick)), /Invalid player/);
  }
});
