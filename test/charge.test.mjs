import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  S,
  HZ,
  COLS,
  UZI,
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
  const end = center + 2 * (dx + dy * COLS);
  assert.deepEqual(z.charge, { phase: "windup", target: end });
  assert.equal(g.events.filter((e) => e.type === "windup").length, 1);
  assert.equal(z.delay, charge.windup);
  // One rank is a line perpendicular to the rush, both tiles across.
  const row = (n, kind = FORTIFIED) => {
    const x = z.x + Number(dx > 0) + n * dx,
      y = z.y + Number(dy > 0) + n * dy;
    for (const side of [0, 1]) g.place(x + side * Math.abs(dy), y + side * Math.abs(dx), kind, 1);
  };
  return { g, z, p: g.w.players[0], row, end };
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
    if (g.events.some((e) => e.type === "crash")) break;
  }
  assert.equal(events.filter((e) => e.type === "crash").length, z.hp > 0 ? 1 : 0);
  return events;
}

function diagonal(dx = 1, dy = 1, count = 1) {
  const g = new Game(
    Array.from({ length: count }, (_, i) => i + 1),
    123,
  );
  for (const w of [...g.w.walls]) g.remove(w);
  Object.assign(g.w, { wave: 10, intermission: 0, spawning: 1 });
  const dir = dx + dy * COLS;
  const start = center - 4 * dir;
  for (const p of g.w.players) Object.assign(p, { x: aimX(center), y: aimY(center), inv: 0 });
  // The ID breaks path ties. Start one walking step east or west of
  // the diagonal so the ordinary approach sets up the attack.
  g.w.nextId = dx > 0 ? 1 : 3;
  g.spawnAt(start - 2 * dx, g.w.nextId++, g.w.spawned++, COLOSSUS);
  const z = g.w.zombies[0];
  z.delay = 1;
  g.step({});
  assert.equal(z.x + z.y * COLS, start);
  assert.equal(z.charge, undefined);
  for (let i = 0; i < variants[COLOSSUS].stepTicks; i++) g.step({});
  const end = start + 8 * dir;
  assert.deepEqual(z.charge, { phase: "windup", target: end });
  return { g, z, p: g.w.players[0], start, end, dir };
}

test("all four diagonal charges lock, cross the lane, throw sideways and land on the warning", () => {
  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) {
      const { g, z, p, end, dir } = diagonal(dx, dy, 3);
      const [, edge, outside] = g.w.players;
      // Halfway between strides, just inside and outside the red lane.
      edge.x += dx * (S + 11);
      edge.y += dy * (S - 11);
      outside.x += dx * (S + 12);
      outside.y += dy * (S - 12);
      assert.equal(chargeTarget(z, [edge], terrain), end);
      assert.equal(chargeTarget(z, [outside], terrain), undefined);
      const events = run(g, z, () => {
        assert.equal(z.charge.target, end);
        assert.equal(Math.abs((end - z.x - z.y * COLS) % (2 * dir)), 0);
        assert.deepEqual(unpackWorld(packWorld(g.w)).zombies[0], z);
        return {};
      });
      assert.equal(z.x + z.y * COLS, end);
      assert.equal(z.charge.phase, "cooldown");
      assert.equal(events.filter((e) => e.type === "ouch").length, 2);
      assert.deepEqual(
        g.w.players.map((q) => q.health),
        [30, 30, 100],
      );
      assert.deepEqual(
        events.find((e) => e.type === "crash"),
        { type: "crash", x: aimX(end), y: aimY(end) },
      );
      assert.equal((p.x - aimX(center)) * dx + (p.y - aimY(center)) * dy, 0);
      assert.ok(Math.abs(Math.hypot(p.x - aimX(center), p.y - aimY(center)) - 3 * S) < 1);
    }
});

test("a diagonal dodge leaves the marked impact fixed, and scenery between steps blocks aim", () => {
  const { g, z, p, start, end, dir } = diagonal();
  const solid = terrain.slice();
  // The anchors can both fit while the shoulders clip a solid corner.
  solid[start + 2] = 1;
  assert.equal(chargeTarget(z, [p], solid), undefined);
  solid[start + 2] = 0;
  solid[start + 2 + COLS] = 1;
  assert.equal(chargeTarget(z, [p], solid), undefined);
  solid[start + 2 + COLS] = 0;
  solid[start + 6 * dir + 2 + COLS] = 1;
  assert.equal(chargeTarget(z, [p], solid), start + 6 * dir);
  const events = run(g, z, (i) => (i < 15 ? { 1: { ...idle(), dx: 1, dy: -1 } } : {}));
  assert.equal(p.health, 100);
  assert.equal(z.x + z.y * COLS, end);
  assert.ok(!events.some((e) => e.type === "ouch"));
});

test("a diagonal charge breaks a straight fortified row once, and stops at the second row", () => {
  for (const dx of [-1, 1])
    for (const dy of [-1, 1])
      for (const rows of [1, 2]) {
        const { g, z, p, end } = diagonal(dx, dy);
        for (let n = 0; n < rows; n++)
          for (let side = -2; side <= 2; side++)
            g.place(
              z.x + Number(dx > 0) + (2 + n) * dx,
              z.y + Number(dy > 0) + (2 + side) * dy,
              FORTIFIED,
              1,
            );
        Object.assign(p, { x: aimX(end), y: aimY(end) });
        run(g, z);
        assert.equal(z.charge.phase, rows === 1 ? "cooldown" : "dazed");
        assert.equal(p.health, rows === 1 ? 30 : 100);
      }
});

test("waiting for a blast trap never counts a diagonal wall twice, even after a reload", () => {
  for (const n of [2, 3]) {
    const { g, z, p, end } = diagonal();
    for (let side = -2; side <= 2; side++) g.place(z.x + n, z.y + n + side, FORTIFIED, 1);
    g.place(z.x + n + 1, z.y + n + 1, BLAST_WALL, 1);
    Object.assign(p, { x: aimX(end), y: aimY(end) });
    let resumed;
    const events = run(g, z, () => {
      if (!resumed && z.charge.phase === "breach") resumed = new Game([], 0, unpackWorld(packWorld(g.w)));
      return {};
    });
    assert.equal(events.filter((e) => e.type === "burst").length, 1);
    assert.ok(resumed);
    run(resumed, resumed.w.zombies[0]);
    assert.equal(z.charge.phase, "cooldown");
    assert.equal(z.x + z.y * COLS, end);
    assert.equal(checkpointHash(g.w), checkpointHash(resumed.w));
  }
});

test("a Colossus locks one lane, gives time to sidestep and never tracks the dodge", () => {
  const { g, z, p, end } = lane();
  const start = z.x;
  const events = run(g, z, (i) => {
    if (i < charge.windup) assert.equal(z.x, start);
    assert.equal(z.y, 30);
    assert.equal(z.charge.target, end);
    return i >= 15 && i < 30 ? { 1: { ...idle(), dy: 1 } } : {};
  });
  assert.equal(p.health, 100);
  assert.ok(p.y - aimY(center) > charge.radius);
  assert.deepEqual(z.charge, { phase: "cooldown", turns: charge.cooldown });
  assert.equal(z.x, 44);
  assert.deepEqual(
    events.filter((e) => e.type === "crash"),
    [{ type: "crash", x: aimX(end), y: aimY(end) }],
  );
});

test("a charge hits everyone in range once and leaves the Colossus at normal strength", () => {
  const { g, z, p, end } = lane(1, 0, 5);
  for (const q of g.w.players) q.x = aimX(end);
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
  assert.deepEqual(z.charge, { phase: "cooldown", turns: charge.cooldown });
  assert.equal(z.delay, variants[COLOSSUS].stepTicks);
  assert.equal(p.inv, 18);
  g.damageZombie(z, 8, p);
  assert.equal(z.hp, variants[COLOSSUS].hp - 8);
  // Even a perfectly aligned player can't bait a second immediate rush.
  for (let i = 0; i < charge.cooldown; i++) {
    for (const person of g.w.players) Object.assign(person, { x: (z.x + 7) * S, y: aimY(end) });
    const before = z.x;
    const delay = z.delay;
    for (let t = 0; t < delay; t++) g.step({});
    assert.equal(z.x, before + 2);
    assert.ok(!g.events.some((e) => e.type === "windup"));
  }
  for (const person of g.w.players) Object.assign(person, { x: (z.x + 7) * S, y: aimY(end) });
  for (let i = 0; i < variants[COLOSSUS].stepTicks; i++) g.step({});
  assert.equal(z.charge.phase, "windup");
});

test("after throwing a player the Colossus walks again on its next ordinary turn", () => {
  const { g, z, p } = lane();
  p.x -= 2 * S;
  run(g, z);
  // A new host or camera can join between the landing and the next step.
  const resumed = new Game([], 0, unpackWorld(packWorld(g.w)));
  assert.deepEqual(zombie(z.id, zombieRow(z, 230), 230), z);
  for (const game of [g, resumed]) {
    for (let i = 1; i < variants[COLOSSUS].stepTicks; i++) game.step({});
    assert.equal(game.w.players[0].health, 100 - charge.damage);
    game.step({});
    assert.equal(game.w.players[0].health, 100 - charge.damage);
    assert.notEqual(game.w.zombies[0].x + game.w.zombies[0].y * COLS, center + 2);
    assert.deepEqual(game.w.zombies[0].charge, { phase: "cooldown", turns: charge.cooldown - 1 });
  }
});

test("only a wall that stops the charge opens the three-second double damage window", () => {
  const { g, z, p, row } = lane();
  row(3);
  row(4);
  run(g, z);
  assert.equal(z.delay, charge.recovery);
  g.damageZombie(z, 8, p);
  assert.equal(z.hp, variants[COLOSSUS].hp - 16);
  const x = z.x;
  for (let i = 1; i < charge.recovery; i++) {
    g.step({});
    assert.equal(z.x, x);
    assert.equal(z.charge.phase, "dazed");
  }
  g.step({});
  assert.deepEqual(z.charge, { phase: "cooldown", turns: charge.cooldown - 1 });
  g.damageZombie(z, 8, p);
  assert.equal(z.hp, variants[COLOSSUS].hp - 24);
});

test("ten Uzi shots bring down a full-health Colossus in one daze", () => {
  const { g, z, p, row } = lane();
  row(3);
  row(4);
  run(g, z);
  assert.equal(z.hp, 40);
  const fire = { 1: { ...idle(), slot: UZI, fire: 1, ax: -100 } };
  for (let i = 0; i < 9 * equipment[UZI].manual; i++) g.step(fire);
  assert.equal(z.charge.phase, "dazed");
  assert.equal(z.hp, 4);
  g.step(fire);
  assert.equal(p.kills, 1);
  assert.equal(g.w.crates.length, 1);
});

test("a small bite cannot cancel a slam, stack with it or hide protection from a second slam", () => {
  const { g, p } = lane();
  g.takeBite(p, 10, p.x - S, p.y);
  assert.equal(p.health, 90);
  const resumed = new Game([], 0, unpackWorld(packWorld(g.w)));
  for (const game of [g, resumed]) {
    game.groundHit(center, game.w.zombies[0].id);
    assert.equal(game.w.players[0].health, 30);
    game.groundHit(center, game.w.zombies[0].id);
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
  assert.equal(z.charge.phase, "cooldown");
  assert.equal(z.x, 44);
});

test("back-to-back blast traps can hurt a charge without stopping it", () => {
  const { g, z, p, row, end } = lane();
  row(3, BLAST_WALL);
  row(4, BLAST_WALL);
  const events = run(g, z);
  assert.equal(events.filter((e) => e.type === "burst").length, 4);
  assert.equal(z.hp, variants[COLOSSUS].hp - 4 * equipment[BLAST_WALL].damage);
  assert.equal(z.x + z.y * COLS, end);
  assert.equal(z.charge.phase, "cooldown");
  assert.equal(p.health, 100 - charge.damage);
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
      assert.equal(z.charge.phase, "dazed");
      assert.equal(events.filter((e) => e.type === "break").length, 2);
      assert.deepEqual(
        g.w.walls.map((b) => b.hp),
        [350, 350],
      );
      assert.ok(g.w.walls.every((b) => (b.x - z.x) * dx + (b.y - z.y) * dy > 0));
    }
});

test("running through several players throws each once and never shortens the charge", () => {
  const { g, z, end } = lane(1, 0, 4);
  const players = g.w.players;
  for (let i = 0; i < players.length; i++) players[i].x = aimX(center + 2 - 2 * i);
  const events = run(g, z);
  assert.deepEqual(
    events.filter((e) => e.type === "crash"),
    [{ type: "crash", x: aimX(end), y: aimY(end) }],
  );
  assert.equal(z.x, 44);
  assert.equal(z.charge.phase, "cooldown");
  assert.equal(events.filter((e) => e.type === "ouch").length, players.length);
  for (const q of players) {
    assert.equal(q.health, 100 - charge.damage);
    assert.equal(q.knockback.by, z.id);
  }
  for (let i = 0; i < charge.throwSteps.length; i++) g.step({});
  for (const [i, q] of players.entries()) {
    assert.equal(Math.abs(q.y - aimY(center)) + Math.abs(q.x - aimX(end - 2 * i)), 3 * S);
  }
});

test("all four charges travel twelve tiles past a close target and throw sideways for six ticks", () => {
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const { g, z, p, end, row } = lane(dx, dy);
    const start = z.x + z.y * COLS;
    const target = start + 6 * (dx + dy * COLS);
    Object.assign(p, { x: aimX(target), y: aimY(target) });
    assert.equal(chargeTarget(z, [p], terrain), end);
    row(3);
    const events = run(g, z);
    assert.equal(z.x + z.y * COLS, start + 12 * (dx + dy * COLS));
    assert.equal(z.charge.phase, "cooldown");
    assert.equal(g.w.walls.length, 0);
    assert.equal(p.health, 100 - charge.damage);
    assert.equal(events.filter((e) => e.type === "ouch").length, 1);
    assert.equal(Math.abs(p.x - aimX(target)), 3 * S * Math.abs(dy));
    assert.equal(Math.abs(p.y - aimY(target)), 3 * S * Math.abs(dx));
    const x = p.x;
    g.step({ 1: { ...idle(), dx: 1 } });
    assert.equal(p.x, x + 3);
  }
});

test("after a long breach a returning player cannot be hit twice by the same run", () => {
  const { g, z, p, row, end } = lane();
  p.x = aimX(center - 6);
  row(7, BLAST_WALL);
  row(9, BLAST_WALL);
  let reentered = false;
  const events = run(g, z, () => {
    if (p.knockback && !p.inv && !reentered) {
      reentered = true;
      p.x = aimX(end);
      p.y = aimY(end);
    }
    return {};
  });
  assert.ok(reentered);
  assert.equal(events.filter((e) => e.type === "ouch").length, 1);
  assert.equal(p.health, 100 - charge.damage);
  assert.equal(z.x, 44);
});

test("a throw stops at a one-block wall and never forces the player through it", () => {
  const { g, z, p } = lane();
  // Player 1 goes up from the center. Leave room for two tiles of flight.
  g.place(42, 27);
  g.place(43, 27);
  run(g, z);
  for (let i = 0; i < charge.throwSteps.length; i++) g.step({});
  assert.equal(p.y, 28 * S + 4);
  assert.equal(p.health, 100 - charge.damage);
  g.step({ 1: { ...idle(), dy: 1 } });
  assert.equal(p.y, 28 * S + 7);
});

test("a player who takes the charge before the second fortified line is thrown only once", () => {
  const { g, z, p, row } = lane(1, 0, 2);
  row(1);
  row(7);
  const friend = g.w.players[1];
  friend.x = aimX(center - 4);
  const events = run(g, z);
  assert.equal(p.health, 100);
  assert.equal(friend.health, 100 - charge.damage);
  assert.equal(events.filter((e) => e.type === "ouch").length, 1);
  assert.equal(z.charge.phase, "dazed");
  assert.ok(friend.knockback);
});

test("a protected player and a downed teammate do not block the lane", () => {
  const { g, z, end } = lane(1, 0, 3);
  const [a, b, c] = g.w.players;
  a.inv = 200;
  b.health = 0;
  b.x = aimX(center - 4);
  c.x = aimX(end);
  run(g, z);
  assert.equal(z.x + z.y * COLS, end);
  assert.equal(a.health, 100);
  assert.equal(a.knockback, undefined);
  assert.equal(b.health, 0);
  assert.equal(b.knockback, undefined);
  assert.equal(c.health, 100 - charge.damage);
});

test("a charge can end early at solid scenery, even if the player already dodged", () => {
  const { z, p } = lane();
  // Put a solid obstacle at x=38, y=14. The last open two-tile step is y=12.
  const at = 38 + 4 * COLS;
  const wall = terrain.slice();
  wall.fill(0);
  wall[38 + 14 * COLS] = 1;
  const target = chargeTarget({ ...z, x: 38, y: 4 }, [{ ...p, x: aimX(at), y: aimY(at + 6 * COLS) }], wall);
  assert.equal(target, at + 8 * COLS);
  // A real charge heading for the arena edge must not wrap into the next row.
  const game = new Game([1], 17);
  Object.assign(game.w, { wave: 10, intermission: 0, spawning: 1 });
  Object.assign(game.w.players[0], { x: aimX(COLS - 6 + 30 * COLS), y: aimY(center), inv: 0 });
  game.spawnAt(COLS - 14 + 30 * COLS, game.w.nextId++, game.w.spawned++, COLOSSUS);
  const big = game.w.zombies[0];
  big.delay = 1;
  for (let i = 0; i <= variants[COLOSSUS].stepTicks; i++) game.step({});
  assert.deepEqual(big.charge, { phase: "windup", target: COLS - 4 + 30 * COLS, wall: true });
  const resumed = new Game([], 0, unpackWorld(packWorld(game.w)));
  for (const instance of [game, resumed]) {
    const boss = instance.w.zombies[0];
    run(instance, boss, (i) => (i < 20 ? { 1: { ...idle(), dy: 1 } } : {}));
    assert.equal(boss.x, COLS - 4);
    assert.equal(instance.w.players[0].health, 100);
    assert.equal(boss.charge.phase, "dazed");
  }
});

test("another giant blocking the lane is not a wall", () => {
  const { g, z, p } = lane();
  g.spawnAt(center - 6, g.w.nextId++, g.w.spawned++, COLOSSUS);
  g.w.zombies[1].delay = 120;
  run(g, z);
  assert.equal(z.x, 34);
  assert.equal(z.charge.phase, "cooldown");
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

test("aiming and hitting use the same edge of the lane", () => {
  const { g, z, p, end } = lane(1, 0, 2);
  const other = g.w.players[1];
  p.x = other.x = aimX(center - 4);
  p.y += charge.contact;
  other.y = p.y + 1;
  assert.equal(chargeTarget(z, [p], terrain), end);
  assert.equal(chargeTarget(z, [other], terrain), undefined);
  run(g, z);
  assert.equal(p.health, 100 - charge.damage);
  assert.equal(other.health, 100);
});

test("solid scenery, fake player hints and off-axis players never start a charge", () => {
  const { z, p, end } = lane();
  assert.equal(chargeTarget(z, [p], terrain), end);
  assert.equal(chargeTarget(z, [{ ...p, id: 0 }], terrain), undefined);
  assert.equal(chargeTarget(z, [{ ...p, health: 0 }], terrain), undefined);
  assert.equal(chargeTarget(z, [{ ...p, y: p.y + 2 * S }], terrain), undefined);
  const solid = terrain.slice();
  solid[36 + 31 * COLS] = 1;
  assert.equal(chargeTarget(z, [p], solid), undefined);
  const other = { ...p, id: 2, x: p.x - 2 * S };
  assert.equal(chargeTarget(z, [p, other], terrain), end);
  assert.equal(chargeTarget(z, [other, p], terrain), end);
});

test("snapshots and display rows keep the exact phase and breach across a clock change", () => {
  const { g, z, row } = lane();
  row(1);
  row(5, BLAST_WALL);
  row(7);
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
