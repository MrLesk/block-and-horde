import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  S,
  HZ,
  COLS,
  BARRICADE,
  FORTIFIED,
  SPIKES,
  BLAST_WALL,
  equipment,
  idle,
  variants,
  checkpointHash,
  terrain,
} from "../src/game.ts";
import { COLOSSUS, wideCells } from "../src/infected.ts";
import { charge, chargeTarget, aimX, aimY } from "../src/charge.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";
import { zombie, zombieRow, valid, ZOMBIE } from "../src/regions/scene.ts";

const center = 42 + 30 * COLS;
function lane(dx = 1, dy = 0, players = 1) {
  const g = new Game(
    Array.from({ length: players }, (_, i) => i + 1),
    123,
  );
  for (const w of [...g.w.walls]) g.remove(w);
  Object.assign(g.w, { wave: 10, intermission: 0, spawning: 1 });
  for (const p of g.w.players) Object.assign(p, { x: aimX(center), y: aimY(center), inv: 0 });
  g.spawnAt(center - (dx + dy * COLS) * 12, g.w.nextId++, g.w.spawned++, COLOSSUS);
  const z = g.w.zombies[0];
  z.delay = 1;
  g.step({});
  assert.equal(z.charge, undefined);
  for (let i = 0; i < variants[COLOSSUS].stepTicks; i++) g.step({});
  assert.deepEqual(z.charge, { phase: "windup", target: center });
  assert.equal(g.events.filter((e) => e.type === "windup").length, 1);
  assert.equal(z.delay, charge.windup);
  // One rank is a line perpendicular to the rush, both tiles across.
  const row = (n, kind = FORTIFIED) => {
    const x = z.x + Number(dx > 0) + n * dx,
      y = z.y + Number(dy > 0) + n * dy;
    for (const side of [0, 1]) g.place(x + side * Math.abs(dy), y + side * Math.abs(dx), kind, 1);
  };
  return { g, z, p: g.w.players[0], row };
}
function run(g, z, action = () => ({})) {
  const events = [];
  for (let i = 0; i < 3 * HZ && z.hp; i++) {
    g.step(action(i));
    events.push(...g.events);
    if (z.hp) {
      assert.equal(g.crowd.filter((n) => n === z.id).length, 4);
      for (const offset of wideCells) assert.equal(g.crowd[z.x + z.y * COLS + offset], z.id);
      for (const b of g.w.walls) assert.notEqual(g.crowd[b.x + b.y * COLS], z.id);
    }
    if (z.charge?.phase === "dazed") break;
  }
  assert.equal(events.filter((e) => e.type === "crash").length, z.hp > 0 ? 1 : 0);
  return events;
}

test("a Colossus locks one lane, gives time to sidestep and never tracks the dodge", () => {
  const { g, z, p } = lane();
  const start = z.x;
  const events = run(g, z, (i) => {
    if (i < charge.windup) assert.equal(z.x, start);
    assert.equal(z.y, 30);
    assert.equal(z.charge.target, center);
    return i >= 15 && i < 30 ? { 1: { ...idle(), dy: 1 } } : {};
  });
  assert.equal(p.health, 100);
  assert.ok(p.y - aimY(center) > charge.radius);
  assert.equal(z.x, 40);
  assert.deepEqual(
    events.filter((e) => e.type === "crash"),
    [{ type: "crash", x: aimX(center), y: aimY(center) }],
  );
});

test("charge lands once on everyone in range, respects protection and leaves time to counterattack", () => {
  const { g, z, p } = lane(1, 0, 5);
  const [, edge, safe, shield, down] = g.w.players;
  edge.y += charge.radius;
  safe.y += charge.radius + 1;
  shield.inv = 150;
  down.health = 60;
  const events = run(g, z);
  assert.deepEqual(
    g.w.players.map((p) => p.health),
    [30, 30, 100, 100, 0],
  );
  assert.equal(events.filter((e) => e.type === "ouch").length, 2);
  assert.equal(events.filter((e) => e.type === "down").length, 1);
  assert.equal(z.delay, charge.recovery);
  assert.equal(p.inv, 18);
  g.damageZombie(z, 8, p);
  assert.equal(z.hp, variants[COLOSSUS].hp - 16);
  const x = z.x;
  for (let i = 1; i < charge.recovery; i++) {
    g.step({});
    assert.equal(z.x, x);
    assert.equal(z.charge.phase, "dazed");
    assert.equal(p.health, 30);
  }
  // Even a perfectly aligned player can't bait a second immediate rush.
  for (let i = 0; i < charge.cooldown; i++) {
    for (const person of g.w.players) person.x = (z.x + 7) * S;
    const before = z.x;
    const delay = z.delay;
    for (let t = 0; t < delay; t++) g.step({});
    assert.equal(z.x, before + 2);
    assert.ok(!g.events.some((e) => e.type === "windup"));
  }
  for (const person of g.w.players) person.x = (z.x + 7) * S;
  for (let i = 0; i < variants[COLOSSUS].stepTicks; i++) g.step({});
  assert.equal(z.charge.phase, "windup");
});

test("a small bite cannot cancel a slam, stack with it or hide protection from a second slam", () => {
  const { g, p } = lane();
  g.takeBite(p, 10, p.x - S, p.y);
  assert.equal(p.health, 90);
  const resumed = new Game([], 0, unpackWorld(packWorld(g.w)));
  for (const game of [g, resumed]) {
    game.groundHit(center);
    assert.equal(game.w.players[0].health, 30);
    game.groundHit(center);
    assert.equal(game.w.players[0].health, 30);
  }
  for (let i = 0; i < 18; i++) g.step({});
  g.takeBite(p, 8, p.x - S, p.y);
  for (let i = 0; i < 18; i++) g.step({});
  assert.equal(p.inv, 0);
  assert.equal(p.lastBite, undefined);
});

test("a charge tears through wood, spikes, a blast trap and a single double-width fortified layer", () => {
  const { g, z, p, row } = lane();
  row(1, BARRICADE);
  row(3, SPIKES);
  row(5, BLAST_WALL);
  row(7);
  const events = run(g, z);
  assert.equal(g.w.walls.length, 0);
  assert.equal(events.filter((e) => e.type === "burst").length, 2);
  assert.equal(z.hp, variants[COLOSSUS].hp - 2 * equipment[SPIKES].damage - 2 * equipment[BLAST_WALL].damage);
  assert.equal(p.health, 100 - charge.damage);
  assert.equal(z.x, 40);
});

test("two fortified layers catch the rush in every direction, within a stride or between strides", () => {
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    for (const [first, second] of [
      [3, 4],
      [4, 5],
      [2, 7],
    ]) {
      const { g, z, p, row } = lane(dx, dy);
      row(first);
      row(second);
      // Stand as close to the back of the second layer as collision allows.
      p.x = (z.x + 1) * S + dx * ((second + 1) * S + 5);
      p.y = (z.y + 1) * S + dy * ((second + 1) * S + 5);
      const events = run(g, z);
      assert.equal(p.health, 100);
      assert.equal(events.filter((e) => e.type === "break").length, 2);
      assert.deepEqual(
        g.w.walls.map((b) => b.hp),
        [350, 350],
      );
      assert.ok(g.w.walls.every((b) => (b.x - z.x) * dx + (b.y - z.y) * dy > 0));
    }
});

test("the first fighter in the lane can intercept the slam and save the original target", () => {
  const { g, z, p } = lane(1, 0, 2);
  const friend = g.w.players[1];
  friend.x = aimX(center - 6);
  const events = run(g, z);
  assert.deepEqual(
    events.filter((e) => e.type === "crash"),
    [{ type: "crash", x: friend.x, y: friend.y }],
  );
  assert.equal(friend.health, 30);
  assert.equal(p.health, 100);
});

test("a committed charge still hits defenses when the last target leaves the area", () => {
  const { g, z, row } = lane();
  row(3);
  row(4);
  g.w.players.length = 0;
  let hits = 0;
  for (let i = 0; i < 2 * HZ; i++) {
    g.events = [];
    g.w.tick++;
    g.horde(undefined, []);
    hits += g.events.filter((e) => e.type === "crash").length;
  }
  assert.equal(hits, 1);
  assert.equal(z.charge.phase, "dazed");
  assert.deepEqual(
    g.w.walls.map((b) => b.hp),
    [350, 350],
  );
});

test("an interrupted charge causes no phantom slam, and spikes can kill the giant en route", () => {
  for (const killedBySpike of [false, true]) {
    const { g, z, p, row } = lane();
    if (killedBySpike) {
      z.hp = 1;
      row(3, SPIKES);
    } else {
      g.damageZombie(z, z.hp, p);
    }
    for (let i = 0; i < 3 * HZ; i++) {
      g.step({});
      assert.equal(
        g.events.some((e) => e.type === "crash"),
        false,
      );
    }
    assert.equal(p.health, 100);
    assert.equal(
      g.crowd.some((n) => n === z.id),
      false,
    );
    assert.equal(g.w.kills, 1);
  }
});

test("solid scenery, fake player hints and off-axis players never start a charge", () => {
  const { z, p } = lane();
  assert.equal(chargeTarget(z, [p], terrain), center);
  assert.equal(chargeTarget(z, [{ ...p, id: 0 }], terrain), undefined);
  assert.equal(chargeTarget(z, [{ ...p, health: 0 }], terrain), undefined);
  assert.equal(chargeTarget(z, [{ ...p, y: p.y + 2 * S }], terrain), undefined);
  const solid = terrain.slice();
  solid[36 + 31 * COLS] = 1;
  assert.equal(chargeTarget(z, [p], solid), undefined);
  const other = { ...p, id: 2, x: p.x - 2 * S };
  assert.equal(chargeTarget(z, [p, other], terrain), center - 2);
  assert.equal(chargeTarget(z, [other, p], terrain), center - 2);
});

test("snapshots and display rows keep the exact phase and breach across a clock change", () => {
  const { g, z, row } = lane();
  row(1);
  row(5, BLAST_WALL);
  const phases = new Set();
  for (let i = 0; i < 150; i++) {
    const current = z.charge;
    if (current) phases.add(current.phase);
    const a = zombieRow(z, 230);
    valid(z.id * 8 + ZOMBIE, a);
    assert.deepEqual(zombie(z.id, a, 230), z);
    const packed = packWorld(g.w);
    const restored = unpackWorld(packed);
    assert.deepEqual(restored.zombies[0], z);
    const peer = new Game([], 0, restored);
    g.step({});
    peer.step({});
    assert.equal(checkpointHash(g.w), checkpointHash(peer.w));
    if (i === 0) {
      packed.zombies[0][9] = 1000000;
      assert.equal(unpackWorld(packed), undefined);
      assert.throws(() => valid(z.id * 8 + ZOMBIE, [...a.slice(0, 7), -1000]), /Invalid zombie/);
    }
  }
  assert.deepEqual([...phases], ["windup", "rush", "breach", "dazed", "cooldown"]);
});
