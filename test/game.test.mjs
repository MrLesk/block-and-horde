import { COLOSSUS, occupy, wideCells } from "../src/infected.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  CX,
  CY,
  COLS,
  ROWS,
  coord,
  idle,
  terrain,
  checksum,
  HZ,
  S,
  REVIVE_TICKS,
  CRATE_TICKS,
  CRATE_HEALTH,
  RAPID_TICKS,
  crateLimit,
  dropsCrate,
  PISTOL,
  UZI,
  GRENADE,
  SHOTGUN,
  SPIKES,
  BAZOOKA,
  BLAST_WALL,
  TURRET,
  MINIGUN,
  FLAMETHROWER,
  SNIPER,
  LAUNCHER,
  SNARE,
  cleared,
  BARRICADE,
  FORTIFIED,
  equipment,
  variants,
  zombieKind,
  waveBudget,
  KILLS_PER_BARRICADE,
  defenseSlots,
  WALL_HP,
  wallCell,
  cleanInput,
} from "../src/game.ts";

const counts = (p) => defenseSlots.map((slot) => p[equipment[slot].stock]);

function clear(g) {
  g.w.wave ||= 1;
  g.w.intermission = 0;
  g.w.zombies = [];
  g.crowd.fill(0);
  g.w.spawning = 0;
  for (const a of [...g.w.walls]) g.remove(a);
}
function zombie(g, x, y, hp = 1, kind = 0) {
  const id = g.w.nextId++;
  g.w.zombies.push({ id, kind, x, y, from: x + y * COLS, moved: 0, delay: 1, hp, hit: 0 });
  occupy(g.crowd, g.w.zombies.at(-1));
}
function verify(g) {
  const occupied = new Set();
  for (const z of g.w.zombies) {
    const i = z.y * COLS + z.x;
    assert.ok(z.x > 0 && z.y > 0 && z.x < COLS - 1 && z.y < ROWS - 1);
    for (const offset of z.kind === COLOSSUS ? wideCells : [0]) {
      assert.ok(!occupied.has(i + offset) && !g.terrain[i + offset] && !g.barriers[i + offset]);
      assert.equal(g.crowd[i + offset], z.id);
      occupied.add(i + offset);
    }
  }
  assert.equal(g.crowd.filter(Boolean).length, occupied.size);
  assert.equal(g.barriers.filter(Boolean).length, g.w.walls.filter((a) => a.kind !== SNARE).length);
  for (const a of g.w.walls) assert.equal(g.structureAt(wallCell(a)), a);
}
test("the first step opens wave one without a countdown or free supplies and allows building", () => {
  const g = new Game([1, 2]);
  const w = g.w;
  assert.equal(w.intermission, 0);
  assert.equal(cleared(w), 0);
  assert.equal(w.spawning + w.zombies.length, 0);
  const wallCount = w.walls.length;
  w.players[0].ammo = 1;
  g.leave(2);
  g.addPlayer(3);
  const guest = new Game([], 0, structuredClone(w));
  const frame = {
    1: { ...idle(), slot: SHOTGUN, fire: 1 },
    3: { ...idle(), action: 1, ax: 48, slot: BARRICADE },
  };
  g.step(frame);
  guest.step(frame);
  assert.equal(w.walls.length, wallCount + 1);
  assert.equal(w.players[0].slot, PISTOL);
  assert.equal(w.walls.at(-1).who, 3);
  assert.equal(w.wave, 1);
  assert.equal(w.intermission, 0);
  assert.equal(w.players[1].barricades, equipment[BARRICADE].capacity - 1);
  assert.equal(w.players[0].ammo, 1);
  assert.equal(w.spawning + w.zombies.length, 76);
  assert.equal(cleared(w), 0);
  assert.equal(g.events.filter((e) => e.type === "wave").length, 1);
  assert.equal(checksum(w), checksum(guest.w));
  verify(g);
});
test("wave one uses the players still present at startup", () => {
  const g = new Game([1, 2]);
  g.leave(2);
  g.step({});
  assert.equal(g.w.peak, 1);
  assert.equal(g.w.wave, 1);
  assert.equal(g.w.zombies.length + g.w.spawning, 38);
  assert.equal(g.w.players[0].barricades, equipment[BARRICADE].capacity);
});
test("the last kill refills once and starts the next wave immediately, with live building", () => {
  const g = new Game();
  clear(g);
  zombie(g, CX + 2, CY);
  const p = g.w.players[0];
  p.barricades = 0;
  p.health = 50;
  g.step({ 1: { ...idle(), fire: 1, ax: 48 } });
  assert.equal(g.w.kills, 1);
  assert.equal(g.w.wave, 2);
  assert.equal(g.w.intermission, 0);
  assert.equal(cleared(g.w), 1);
  assert.equal(p.health, 72);
  assert.equal(p.barricades, equipment[BARRICADE].refill);
  assert.equal(g.w.zombies.length + g.w.spawning, waveBudget(2, 1));
  assert.equal(g.events.filter((e) => e.type === "wave").length, 1);
  g.step({ 1: { ...idle(), slot: BARRICADE, action: 1, ax: 48 } });
  assert.equal(g.w.walls.at(-1)?.x, CX + 4);
  assert.equal(p.barricades, equipment[BARRICADE].refill - 1);
  assert.equal(p.health, 72);
});
test("a late join immediately increases pressure, a replacement does not count twice", () => {
  const g = new Game();
  g.step({}, true);
  const total = g.w.spawning + g.w.zombies.length;
  assert.ok(g.addPlayer(2));
  assert.equal(g.w.peak, 2);
  assert.equal(g.w.spawning + g.w.zombies.length, total * 2);
  g.leave(2);
  assert.equal(g.w.peak, 2);
  const left = g.w.spawning;
  g.addPlayer(3);
  assert.equal(g.w.spawning, left);
  assert.equal(g.addPlayer(3), false);
  g.leave(3);
  clear(g);
  g.step({});
  assert.equal(g.w.intermission, 0);
  assert.equal(g.w.peak, 1);
  assert.equal(g.w.wave, 2);
});
test("big rooms add pressure without multiplying every late wave by the full roster", () => {
  for (const size of [1, 2, 6, 7, 8, 10, 100, 1000]) {
    assert.equal(waveBudget(1, size), 38 * size);
    for (const wave of [2, 5, 10, 22, 100]) {
      const count = waveBudget(wave, size);
      assert.ok(count > waveBudget(wave - 1, size));
      assert.ok(count > waveBudget(wave, size - 1));
      if (size <= 6) assert.equal(count, waveBudget(wave, 1) * size);
      else assert.ok(count < waveBudget(wave, 1) * size);
    }
  }
  const g = new Game([1, 2, 3, 4, 5, 6]);
  const w = g.w;
  w.wave = 10;
  g.startWave();
  const left = () => w.spawning + w.zombies.length;
  assert.equal(left(), 6 * 190);
  g.addPlayer(7);
  assert.equal(left(), waveBudget(10, 7));
  w.spawning -= Math.floor(left() / 2);
  const remaining = left();
  g.addPlayer(8);
  assert.equal(left(), Math.ceil((remaining * waveBudget(10, 8)) / waveBudget(10, 7)));
  const raised = left();
  g.leave(8);
  g.addPlayer(9);
  g.leave(9);
  assert.equal(left(), raised);
  clear(g);
  g.step({});
  g.step({}, true);
  assert.equal(left(), waveBudget(11, 7));
});
test("a zombie pushed into a player's edge cannot trap a retreat or let the player walk through it", () => {
  const g = new Game();
  clear(g);
  const p = g.w.players[0];
  p.y = CY * S;
  zombie(g, CX, CY - 2, 4, 1);
  const z = g.w.zombies[0];
  g.impact(z, p, PISTOL, 0, 1);
  assert.equal(z.y, CY - 1);
  g.move(p, { ...idle(), dy: -1 });
  assert.equal(p.y, CY * S);
  g.move(p, { ...idle(), dy: 1 });
  assert.equal(p.y, CY * S + 3);
  g.move(p, { ...idle(), dy: 1 });
  assert.equal(p.y, CY * S + 6);
});
test("a late wall can touch a player without pinning a diagonal or a step back", () => {
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [1, 0],
    [-1, 0],
  ]) {
    const g = new Game();
    clear(g);
    const p = g.w.players[0];
    const x = coord(CX) + (dx === 1 ? 5 : dx * 6),
      y = coord(CY) + (dy === 1 ? 5 : dy * 6);
    p.x = x;
    p.y = y;
    // A neighbor's barrier can arrive after the player moved into its edge.
    g.place(CX + dx, CY + dy);
    g.move(p, { ...idle(), dx, dy });
    assert.deepEqual([p.x, p.y], [x, y]);
    g.move(p, { ...idle(), dx: -dx || 1, dy: -dy || 1 });
    assert.deepEqual([p.x, p.y], [x + 2 * (-dx || 1), y + 2 * (-dy || 1)]);
    for (let i = 0; i < 5; i++) g.move(p, { ...idle(), dx: -dx, dy: -dy });
    for (let i = 0; i < 10; i++) g.move(p, { ...idle(), dx, dy });
    assert.ok((p.x - x) * dx + (p.y - y) * dy < 0);
  }
});
test("building respects space, uses a barricade, blocks movement and permits salvage", () => {
  const g = new Game();
  clear(g);
  const c = { ...idle(), ax: 36, action: 1 },
    p = g.w.players[0];
  const original = p.barricades;
  g.build(p, { ...c, ax: 0 });
  g.build(p, { ...c, ax: 240 });
  assert.equal(p.barricades, original);
  g.build(p, c);
  assert.equal(p.barricades, original - 1);
  const wall = g.w.walls[0];
  wall.hp -= 220;
  g.build(p, c);
  assert.equal(wall.hp, WALL_HP);
  assert.equal(p.barricades, original - 2);
  for (let n = 0; n < 20; n++) g.move(p, { ...idle(), dx: 1 });
  assert.ok(p.x < coord(CX + 3) - 8);
  g.build(p, { ...c, ax: coord(CX + 3) - p.x, action: 2 });
  assert.equal(g.w.walls.length, 0);
  assert.equal(p.barricades, original - 1);
  zombie(g, CX + 5, CY);
  g.build(p, { ...c, ax: coord(CX + 5) - p.x });
  assert.equal(g.w.walls.length, 0);
});
test("all buildings fit side by side, restore and change one tile at a time", () => {
  const g = new Game();
  clear(g);
  g.w.wave = 9;
  const [p] = g.w.players;
  g.pickup(p, p.x, p.y);
  const kinds = defenseSlots;
  const actions = kinds.map((slot, i) => ({ ...idle(), slot, ax: 3 * S, ay: (i - 1) * S, action: 1 }));
  for (const action of actions) {
    assert.equal(g.plan(p, action).error, undefined);
    g.build(p, action);
    verify(g);
  }
  assert.deepEqual(counts(p), [15, 11, 7, 3, 0, 2]);
  const copy = new Game([], 0, structuredClone(g.w));
  const [builder] = copy.w.players;
  const [barricade, steel, spikes, blast, turret, snare] = copy.w.walls;
  assert.deepEqual(
    copy.w.walls.map((b) => b.kind),
    kinds,
  );
  assert.equal(checksum(g.w), checksum(copy.w));
  steel.hp -= 500;
  copy.build(builder, actions[1]);
  assert.equal(steel.hp, equipment[FORTIFIED].hp);
  copy.build(builder, { ...actions[1], action: 2 });
  assert.equal(copy.barriers[wallCell(steel)], undefined);
  assert.deepEqual(copy.w.walls, [barricade, spikes, blast, turret, snare]);
  assert.deepEqual(counts(builder), [15, 11, 7, 3, 0, 2]);
  assert.equal(copy.plan(builder, actions[1]).error, undefined);
  verify(copy);
});

test("the full tile is reachable when the center is in range", () => {
  const g = new Game();
  clear(g);
  const [p] = g.w.players;
  for (const ax of [7 * S - S / 2, 7 * S + S / 2 - 1]) {
    const plan = g.plan(p, { ...idle(), slot: BARRICADE, action: 1, ax });
    assert.equal(plan.x, CX + 7);
    assert.equal(plan.error, undefined);
  }
  assert.equal(g.plan(p, { ...idle(), ax: 7 * S + S / 2 }).error, "Out of reach");
});

test("crowding behind the front zombie increases damage and creates a breach", () => {
  function crowd(n) {
    const g = new Game();
    clear(g);
    for (let i = -7; i <= 7; i++) g.place(CX + i, CY - 2);
    for (let i = 0; i < n; i++) zombie(g, CX, CY - 3 - i);
    g.step({});
    return g;
  }
  const single = crowd(1),
    pile = crowd(5);
  assert.ok(pile.w.walls[7].hp < single.w.walls[7].hp);
  const target = pile.w.walls[7];
  target.hp = 1;
  for (let i = 0; i < variants[0].stepTicks; i++) pile.step({});
  assert.ok(!pile.w.walls.includes(target));
  verify(pile);
});
test("movement, combat, waves and restored snapshots stay in sync", () => {
  const g = new Game([1, 2], 123);
  let copy;
  for (let t = 0; t < 90 * HZ; t++) {
    if (t % 120 === 23) copy = new Game([], 0, JSON.parse(JSON.stringify(g.w)));
    const input = {
      1: { ...idle(), fire: 2, dx: Math.sign((t % 240) - 120) },
      2: { ...idle(), fire: 2, action: t % 90 ? 0 : 1, ax: -36 },
    };
    g.step(input, true);
    copy?.step(input, true);
    if (copy) assert.equal(checksum(g.w), checksum(copy.w));
    if (t % 30 === 0) verify(g);
  }
  assert.ok(g.w.kills > 50 && g.w.wave >= 2);
});
test("co-op can revive downed players and ends on the last fall", () => {
  const g = new Game([1, 2]);
  clear(g);
  g.w.intermission = 180;
  const [a, b] = g.w.players;
  a.health = 0;
  for (let i = 0; i < 60; i++) g.step({});
  assert.equal(a.health, 60);
  a.health = 0;
  g.leave(b.id);
  assert.ok(g.w.over);
  const solo = new Game();
  for (let i = 0; i < 90 * HZ && !solo.w.over; i++) solo.step({});
  assert.ok(solo.w.over);
  const ended = solo.w.tick;
  solo.step({});
  assert.equal(solo.w.tick, ended);
});
test("a bite interrupts a rescue and a fresh revive cannot start a rescue chain", () => {
  const g = new Game([1, 2, 3]);
  clear(g);
  const [a, b, c] = g.w.players;
  a.inv = 0;
  b.health = c.health = 0;
  c.x = b.x - 2 * S;
  c.y = b.y;
  zombie(g, CX + 1, CY);
  g.w.zombies[0].delay = 30;
  for (let i = 0; i < 29; i++) g.step({});
  assert.equal(b.revive, 29);
  g.step({});
  assert.ok(a.health < 100);
  g.step({});
  assert.equal(b.revive, 0);
  for (let i = 0; i < REVIVE_TICKS; i++) g.step({});
  assert.equal(b.health, 0);
  clear(g);
  g.w.spawning = 1;
  g.w.countdown = 500;
  const recovery = a.inv + REVIVE_TICKS;
  for (let i = 0; i < recovery; i++) g.step({});
  assert.equal(b.health, 60);
  assert.equal(c.revive, 0);
  for (let i = 0; i < 30; i++) g.step({});
  assert.equal(c.revive, 0, "the only fighter near C is still protected");
  for (let i = 0; i < 100; i++) g.step({});
  assert.equal(c.health, 60);
});
test("corrupt commands cannot move a fighter arbitrarily or use defenses", () => {
  assert.deepEqual(cleanInput({ dx: 300, dy: -5, ax: Infinity, action: -1, fire: 5 }), {
    ...idle(),
    dx: 1,
    dy: -1,
  });
  for (const slot of [null, 1.5, "1", -1, equipment.length, Infinity, {}, NaN]) {
    assert.deepEqual(cleanInput({ slot, ammo: 800 }), idle());
  }
  assert.equal(cleanInput({ slot: FORTIFIED }).slot, FORTIFIED);
  assert.deepEqual(cleanInput({ action: 3, slot: GRENADE, grenades: 10 }), {
    ...idle(),
    action: 3,
    slot: GRENADE,
  });
  assert.equal(cleanInput({ action: 4 }).action, 0);
});

test("a cornered zombie breaks the wall before it can touch the defender", () => {
  const g = new Game();
  clear(g);
  const p = g.w.players[0];
  p.inv = 0;
  // Face the open endpoint, with one of the two direct approaches covered.
  zombie(g, CX + 1, CY + 1);
  g.place(CX, CY + 1);
  g.w.walls[0].hp = 4;
  g.step({});
  assert.equal(p.health, 100);
  assert.equal(g.w.walls.length, 0);
  for (let n = 0; n < variants[0].stepTicks; n++) g.step({});
  assert.ok(p.health < 100);
});

test("the starting pistol is unlimited, the Uzi is faster and consumes one shot per use", () => {
  const g = new Game([1, 2]);
  clear(g);
  g.w.spawning = 1;
  g.w.countdown = 3000;
  const [a, b] = g.w.players;
  assert.equal(a.slot, PISTOL);
  assert.equal(b.slot, PISTOL);
  const capacity = equipment[UZI].capacity;
  const fire = { ...idle(), fire: 1, ax: 200 };
  g.step({ 1: fire, 2: { ...fire, slot: UZI } });
  assert.ok(a.cool > b.cool * 2);
  assert.equal(a.ammo, capacity);
  assert.equal(b.ammo, capacity - 1);
  g.step({ 1: { ...fire, slot: UZI }, 2: { ...fire, slot: PISTOL } });
  assert.equal(g.events.filter((e) => e.type === "fire").length, 0, "cycling does not clear a cooldown");
  g.step({ 1: { ...idle(), slot: PISTOL }, 2: { ...idle(), slot: UZI } });
  for (let t = 0; t < 1000; t++) g.step({ 1: fire, 2: fire });
  assert.equal(a.ammo, capacity);
  assert.equal(b.ammo, 0);
  assert.equal(b.slot, PISTOL);
  assert.equal(b.gun, PISTOL);
  assert.ok(a.cool > 0 && b.cool > 0, "both pistols still fire");
  g.w.spawning = 0;
  g.step({});
  assert.equal(a.ammo, capacity);
  assert.equal(b.ammo, equipment[UZI].refill);
  g.addPlayer(3);
  assert.equal(g.w.players[2].slot, PISTOL);
  assert.equal(g.w.players[2].ammo, capacity);
});

test("auto-fire waits for a target and can cover a builder with their last weapon", () => {
  const g = new Game();
  clear(g);
  g.w.spawning = 1;
  g.w.countdown = 30;
  const p = g.w.players[0];
  g.step({ 1: { ...idle(), slot: UZI, fire: 2 } });
  assert.equal(p.ammo, equipment[UZI].capacity);
  zombie(g, CX + 5, CY, 3, 2);
  g.step({ 1: { ...idle(), slot: FORTIFIED, fire: 1 } });
  assert.equal(p.ammo, equipment[UZI].capacity);
  g.step({ 1: { ...idle(), slot: FORTIFIED, fire: 2, action: 1, ax: 36 } });
  assert.equal(p.ammo, equipment[UZI].capacity - 1);
  assert.equal(p.slot, FORTIFIED);
  assert.equal(g.w.zombies[0].hp, 1);
  assert.equal(g.w.walls[0].kind, FORTIFIED);
});

test("no ammunition is spent during a break, even if the player holds fire", () => {
  const g = new Game();
  const p = g.w.players[0];
  g.w.wave = 15;
  g.w.intermission = 120;
  for (const slot of [PISTOL, UZI, SHOTGUN, MINIGUN, BAZOOKA, FLAMETHROWER, SNIPER, LAUNCHER, GRENADE]) {
    g.step({ 1: { ...idle(), slot, fire: 1, action: slot === GRENADE ? 3 : 0, ax: 120 } });
    const item = equipment[slot];
    if ("stock" in item) assert.equal(p[item.stock], item.capacity);
    assert.equal(p.cool, 0);
    assert.ok(!g.events.some((e) => e.type === "fire" || e.type === "toss"));
  }
});

test("manual fire is faster, the Uzi hits harder and the minigun clears a line of walkers", () => {
  for (const slot of [PISTOL, UZI, SHOTGUN, MINIGUN, BAZOOKA, FLAMETHROWER, SNIPER, LAUNCHER]) {
    assert.ok(equipment[slot].manual < equipment[slot].auto);
  }
  for (const slot of [PISTOL, UZI, MINIGUN]) {
    const g = new Game();
    clear(g);
    g.w.wave = 8;
    for (const d of [7, 5, 3]) zombie(g, CX + d, CY, 5, 3);
    g.step({ 1: { ...idle(), slot, fire: 1, ax: 120 } });
    const hp = g.w.zombies.map((z) => z.hp);
    assert.deepEqual(hp, slot === PISTOL ? [5, 5, 4] : slot === UZI ? [5, 3, 3] : [5, 4, 4]);
    assert.equal(g.events[0].tx, coord(CX + (slot === PISTOL ? 3 : 5)));
  }
});

test("one sniper round hits the nearest eight in line, even with shuffled spawns and a surviving target", () => {
  for (const fire of [1, 2]) {
    const g = new Game([1, 2]);
    clear(g);
    g.w.wave = 8;
    const [p, ally] = g.w.players;
    Object.assign(ally, { x: coord(CX + 2), y: p.y, inv: 0 });
    g.place(CX + 3, CY, FORTIFIED);
    for (const d of [22, 14, 4, 18, 8, 12, 16, 20, 6, 10]) zombie(g, CX + d, CY, d === 6 ? 9 : 5, 3);
    zombie(g, CX - 5, CY);
    zombie(g, CX + 7, CY + 1);
    for (const z of g.w.zombies) z.delay = 100;
    const input = { ...idle(), slot: SNIPER, ax: 120, fire };
    const preview = [];
    g.control({ ...p }, input, preview);
    assert.equal(preview.length, 1);
    assert.equal(preview[0].tx, coord(CX + 18));
    assert.equal(p.rounds, equipment[SNIPER].capacity);
    assert.equal(g.w.kills, 0);
    g.step({ 1: input });
    assert.deepEqual(g.events.filter((e) => e.type === "fire"), preview);
    assert.deepEqual(g.w.zombies.map((z) => [z.x - CX, z.hp]), [[22, 5], [20, 5], [6, 4], [-5, 1], [7, 1]]);
    assert.equal(p.kills, 7);
    assert.equal(ally.health, 100);
    assert.equal(p.rounds, equipment[SNIPER].capacity - 1);
    verify(g);
  }
});

test("the checksum distinguishes spent sniper ammo from spent fuel", () => {
  const { w } = new Game();
  const [p] = w.players;
  p.rounds = 0;
  const emptyRifle = checksum(w);
  p.rounds = equipment[SNIPER].capacity;
  p.fuel = 0;
  assert.notEqual(checksum(w), emptyRifle);
});

test("a sniper round stops at solid scenery", () => {
  const g = new Game();
  clear(g);
  g.w.wave = 8;
  g.w.players[0].y = coord(CY + 5);
  // The bullet stops at the car. Put the last walker beyond both explosions.
  for (const d of [5, 8, 23]) zombie(g, CX + d, CY + 5);
  for (const z of g.w.zombies) z.delay = 100;
  g.step({ 1: { ...idle(), slot: SNIPER, ax: 400, fire: 1 } });
  assert.deepEqual(g.w.zombies.map((z) => z.x), [CX + 23]);
  assert.ok(g.events.some((e) => e.type === "burst"));
  assert.equal(g.w.kills, 2);
});

test("manual and automatic attacks pass through teammates and both wall types without friendly fire", () => {
  for (const slot of [PISTOL, UZI]) {
    for (const fire of [1, 2]) {
      const g = new Game([1, 2]);
      clear(g);
      g.w.spawning = 1;
      g.w.countdown = HZ;
      const [a, b] = g.w.players;
      b.x = coord(CX + 2);
      b.y = a.y;
      a.inv = b.inv = 0;
      a.health = b.health = 1;
      g.place(CX + 3, CY);
      g.place(CX + 4, CY, FORTIFIED);
      const walls = structuredClone(g.w.walls);
      zombie(g, CX + 6, CY);
      zombie(g, CX + 8, CY);
      g.step({ 1: { ...idle(), slot, fire, ax: 120 } });
      assert.equal(a.kills, slot === PISTOL ? 1 : 2);
      if (slot === PISTOL) assert.equal(g.w.zombies[0].id, 2, "the nearest walker takes the shot");
      assert.equal(a.health, 1);
      assert.equal(b.health, 1);
      assert.deepEqual(g.w.walls, walls);
      assert.ok(!g.events.some((e) => e.type === "ouch" || e.type === "down"));
    }
  }
});

test("friendly fire uses confirmed hits and never pays for a fallen teammate", () => {
  const g = new Game([1, 2]);
  clear(g);
  const [a, b] = g.w.players;
  assert.equal(g.w.friendlyFire, false);
  g.w.friendlyFire = true;
  b.x = coord(CX + 2);
  b.y = a.y;
  a.inv = b.inv = 0;
  b.health = 10;
  zombie(g, CX + 6, CY);
  a.barricades = 0;
  g.shoot(a, PISTOL, 1, 0, false, []);
  assert.equal(b.health, 10, "prediction cannot cause damage");
  g.shoot(a, PISTOL, 1, 0);
  assert.equal(b.health, 0);
  assert.equal(a.health, 100);
  assert.equal(a.barricades, 0);
  assert.equal(a.kills, 0);
  assert.equal(g.w.kills, 0);
  assert.equal(g.w.zombies[0].hp, 1);
  assert.equal(g.events.filter((e) => e.type === "down" && e.who === b.id && e.tx === undefined).length, 1);
  g.shoot(a, PISTOL, 1, 0);
  assert.equal(g.w.kills, 1, "a downed player no longer blocks shots");
});

test("friendly fire includes your own explosions and respects protection and switching off", () => {
  for (const kind of [GRENADE, BAZOOKA, BLAST_WALL]) {
    const g = new Game([1, 2]);
    clear(g);
    const [a, b] = g.w.players;
    b.x = coord(CX + 1);
    b.y = a.y;
    a.inv = 0;
    b.inv = 1;
    const blast = { who: a.id, tx: a.x, ty: a.y };
    g.w.friendlyFire = true;
    g.explode(blast, kind);
    assert.equal(a.health, 100 - equipment[kind].damage * 10);
    assert.equal(b.health, 100, "spawn protection");
    b.inv = 0;
    g.explode(blast, kind);
    assert.equal(a.health, b.health, "the same volley cannot hurt the same player twice");
    a.inv = b.inv = 0;
    g.w.friendlyFire = false;
    g.explode(blast, kind);
    assert.equal(b.health, 100 - equipment[kind].damage * 10);
    assert.equal(a.health, b.health);
  }
});

test("bullets and pellets pass over every defense and never damage blocks next to their target", () => {
  for (const slot of [PISTOL, UZI, SHOTGUN, MINIGUN])
    for (const fire of [1, 2]) {
      const g = new Game([1]);
      clear(g);
      Object.assign(g.w, { wave: 8, friendlyFire: true });
      const p = g.w.players[0];
      for (const [i, kind] of [BARRICADE, FORTIFIED, SPIKES, BLAST_WALL].entries())
        g.place(CX + i + 2, CY, kind, p.id);
      zombie(g, CX + 6, CY);
      zombie(g, CX + 17, CY + 10);
      for (const z of g.w.zombies) z.delay = 100;
      const before = structuredClone(g.w.walls);
      g.step({ 1: { ...idle(), fire, ax: 120, slot } });
      assert.equal(p.kills, 1, equipment[slot].name);
      assert.deepEqual(g.w.walls, before);
      assert.equal(g.events.filter((e) => e.type === "burst").length, 0);
      verify(g);
    }
});

test("grenades and rockets fly over defenses before the blast damages blocks around a zombie", () => {
  for (const slot of [GRENADE, BAZOOKA]) {
    const g = new Game([1, 2]);
    clear(g);
    const [p, guest] = g.w.players;
    Object.assign(g.w, { wave: 8, friendlyFire: true });
    guest.y = coord(CY + 9);
    g.place(CX + 2, CY, BLAST_WALL, p.id);
    g.place(CX + 9, CY, BARRICADE, p.id);
    g.place(CX + 10, CY - 1, FORTIFIED, guest.id);
    g.place(CX + 10, CY + 1, SPIKES, p.id);
    g.place(CX + 10, CY + 4, FORTIFIED);
    g.place(CX + 10, CY + 7, BARRICADE, p.id);
    zombie(g, CX + 10, CY);
    zombie(g, CX + 18, CY);
    for (const z of g.w.zombies) z.delay = 200;
    const loot = { x: coord(CX + 11), y: coord(CY), end: g.w.tick + 200 };
    g.w.crates.push(loot);
    const before = structuredClone(g.w.walls);
    const cmd = { ...idle(), ax: 10 * S, slot };
    if (slot === GRENADE) cmd.action = 3;
    else cmd.fire = 1;
    g.step({ 1: cmd });
    const projectile = (slot === GRENADE ? g.w.grenades : g.w.rockets)[0];
    assert.equal(projectile.tx, coord(CX + 10));
    for (let i = 0; i < 20; i++) {
      assert.deepEqual(g.w.walls, before);
      g.step({});
      if (g.events.some((e) => e.type === "burst")) break;
    }
    const burst = g.events.find((e) => e.type === "burst");
    assert.ok(burst && Math.abs(burst.x - coord(CX + 10)) < S);
    assert.equal(p.kills, 1);
    const block = (dx, dy) => g.barriers[CX + dx + (CY + dy) * COLS];
    assert.equal(block(2, 0).fuse, 0);
    assert.equal(block(9, 0)?.hp, slot === GRENADE ? 180 : undefined);
    assert.equal(block(10, -1).hp, slot === GRENADE ? 820 : 640);
    assert.equal(block(10, 1), undefined);
    assert.equal(block(10, 4).hp, slot === GRENADE ? 910 : 820);
    assert.equal(block(10, 7).hp, WALL_HP);
    assert.ok(g.w.crates.includes(loot));
    assert.equal(g.events.filter((e) => e.type === "break").length, slot === GRENADE ? 1 : 2);
    verify(g);
  }
});

test("blast wall chains finish every fuse even when earlier blocks vanish during the same step", () => {
  const g = new Game([1]);
  clear(g);
  g.w.friendlyFire = true;
  for (const x of [3, 4, 5, 6]) {
    g.place(CX + x, CY - 1, SPIKES, 1);
    g.place(CX + x, CY, BLAST_WALL, 1);
    if (x === 3 || x === 6) g.light(g.w.walls.at(-1));
  }
  g.place(CX + 3, CY + 1, FORTIFIED, 1);
  g.w.tick = equipment[BLAST_WALL].fuse;
  g.resolveExplosives();
  assert.equal(g.events.filter((e) => e.type === "burst").length, 2);
  assert.equal(g.events.filter((e) => e.type === "break").length, 4);
  assert.equal(g.w.walls.at(-1).hp, 640);
  assert.equal(g.w.walls.filter((b) => b.fuse === 2 * equipment[BLAST_WALL].fuse).length, 2);
  verify(g);
  g.w.tick += equipment[BLAST_WALL].fuse;
  g.resolveExplosives();
  assert.equal(g.events.filter((e) => e.type === "burst").length, 4);
  assert.equal(g.w.walls.length, 1);
  assert.equal(g.w.walls[0].hp, 280);
  verify(g);
});

test("a guest grenade damages only zombies in the circle and survives a mid-flight snapshot", () => {
  const g = new Game([1, 2]);
  clear(g);
  const [a, b] = g.w.players;
  b.x = coord(CX + 1);
  b.y = a.y;
  a.inv = b.inv = 0;
  a.health = b.health = 1;
  g.place(CX + 3, CY, FORTIFIED);
  g.place(CX - 3, CY);
  const walls = structuredClone(g.w.walls);
  a.barricades = b.barricades = 0;
  b.kills = KILLS_PER_BARRICADE - 8;
  for (const [x, y] of [
    [-4, 0],
    [4, 0],
    [0, 5],
    [0, -5],
    [3, 4],
    [-3, 4],
    [3, -4],
    [-3, -4],
  ])
    zombie(g, CX + x, CY + y);
  zombie(g, CX, CY + 3, variants[3].hp, 3);
  zombie(g, CX + 5, CY + 1);
  // Keep the crowd still so the boundary and the damage source are unambiguous.
  for (const z of g.w.zombies) z.delay = 100;
  g.step({ 2: { ...idle(), action: 3, ax: a.x - b.x, slot: GRENADE } });
  assert.equal(b.grenades, 5);
  assert.equal(a.grenades, 6);
  assert.equal(g.w.grenades.length, 1);
  g.addPlayer(3);
  assert.equal(g.w.players[2].grenades, 6);
  g.w.countdown = HZ;
  const copy = new Game([], 0, JSON.parse(JSON.stringify(g.w)));
  copy.w.grenades[0].end++;
  assert.notEqual(checksum(g.w), checksum(copy.w));
  copy.w.grenades[0].end--;
  for (let t = 0; t < equipment[GRENADE].flight; t++) {
    assert.equal(g.w.kills, 0);
    g.step({});
    copy.step({});
    assert.equal(checksum(g.w), checksum(copy.w));
  }
  assert.deepEqual(copy.w, g.w);
  assert.equal(g.w.grenades.length, 0);
  assert.deepEqual(
    g.w.players.map((p) => p.health),
    [1, 1, 100],
  );
  assert.deepEqual(g.w.walls, walls);
  assert.equal(g.w.kills, 8);
  assert.equal(b.kills, KILLS_PER_BARRICADE);
  assert.equal(b.barricades, 1);
  assert.equal(a.barricades, 0);
  assert.deepEqual(
    g.w.zombies.map((z) => z.hp),
    [2, 1],
  );
  assert.equal(g.events.filter((e) => e.type === "burst").length, 1);
  verify(g);
});

test("overlapping grenade hits pay once even if the first player has left", () => {
  for (const leave of [false, true]) {
    const g = new Game([1, 2]);
    clear(g);
    const [a, b] = g.w.players;
    for (let i = -3; i < 5; i++) zombie(g, CX + i, CY + 2);
    for (const z of g.w.zombies) z.delay = 100;
    a.barricades = b.barricades = 0;
    a.kills = KILLS_PER_BARRICADE - 8;
    g.step({
      1: { ...idle(), action: 3 },
      2: { ...idle(), action: 3, ax: a.x - b.x, ay: a.y - b.y },
    });
    if (leave) g.leave(1);
    for (let n = 0; n < equipment[GRENADE].flight; n++) g.step({});
    assert.equal(g.w.kills, 8);
    assert.equal(g.events.filter((e) => e.type === "kill").length, 8);
    assert.equal(b.kills, 0);
    if (!leave) assert.equal(a.kills, KILLS_PER_BARRICADE);
    assert.equal(b.barricades, equipment[BARRICADE].refill);
    if (!leave) assert.equal(a.barricades, 1 + equipment[BARRICADE].refill);
    assert.equal(g.w.intermission, 0);
    assert.equal(g.w.wave, 2);
    assert.equal(g.w.grenades.length, 0);
    verify(g);
  }
});

test("grenades are personal, require a deliberate action, and refill by one per wave", () => {
  const g = new Game([1, 2]);
  clear(g);
  const [a, b] = g.w.players;
  g.w.spawning = 1;
  g.w.countdown = 120;
  const select = { ...idle(), slot: GRENADE };
  const toss = { ...select, action: 3, ax: 64 };
  g.step({ 1: { ...idle(), slot: UZI } });
  for (let t = 0; t < 30; t++) g.step({ 1: { ...select, fire: 2 } });
  assert.equal(a.grenades, 6);
  assert.equal(g.w.grenades.length, 0);
  for (let t = 0; t < 7; t++) g.step({ 1: toss });
  assert.equal(a.grenades, 0);
  assert.equal(a.slot, UZI);
  assert.equal(b.grenades, 6);
  assert.equal(g.w.grenades.length, 6);
  assert.equal(g.events[0].type, "error");
  for (let n = 0; n < equipment[GRENADE].flight; n++) g.step({});
  g.w.spawning = 0;
  g.step({});
  assert.equal(a.grenades, 1);
  assert.equal(b.grenades, 6);
  g.step({ 1: toss });
  assert.equal(a.grenades, 0, "the new grenade can be thrown as soon as the next wave begins");
  assert.equal(g.w.grenades.length, 1);
});

test("a full repair uses one matching defense, even with another tool selected", () => {
  for (const kind of [BARRICADE, FORTIFIED, SPIKES, TURRET]) {
    const g = new Game();
    clear(g);
    g.w.wave = 9;
    const [p] = g.w.players;
    const { hp, stock, name } = equipment[kind];
    const c = { ...idle(), slot: kind === BARRICADE ? FORTIFIED : BARRICADE, ax: 3 * S, action: 1 };
    const other = equipment[c.slot].stock;
    g.place(CX + 3, CY, kind, p.id);
    const [wall] = g.w.walls;
    for (const damaged of [1, hp - 1]) {
      wall.hp = damaged;
      p[stock] = 0;
      const empty = kind === TURRET ? "Find a turret in a gold crate" : "No " + name.toLowerCase() + "s left";
      assert.equal(g.construct(p, c), empty);
      assert.deepEqual([wall.hp, p[stock], p[other]], [damaged, 0, equipment[c.slot].capacity]);
      p[stock] = 1;
      p[other] = 0;
      assert.equal(g.construct(p, c), undefined);
      assert.deepEqual([wall.hp, p[stock], p[other]], [hp, 0, 0]);
      assert.equal(g.construct(p, c), "Already repaired");
      assert.deepEqual([wall.hp, p[stock], p.built], [hp, 0, 0]);
      p[other] = equipment[c.slot].capacity;
    }
  }
});

test("salvage returns only intact defenses, with no free repairs or overfilling", () => {
  for (const slot of defenseSlots) {
    const g = new Game();
    clear(g);
    g.w.wave = 9;
    const [p] = g.w.players;
    const { stock, hp, capacity } = equipment[slot];
    const c = { ...idle(), slot, ax: 48, action: 1 };
    const salvage = { ...c, slot: PISTOL, action: 2 };
    p[stock] = 0;
    g.build(p, c);
    assert.equal(g.w.walls.length, 0);
    p[stock] = 1;
    g.build(p, c);
    assert.equal(g.w.walls[0].hp, hp);
    assert.equal(p[stock], 0);
    g.build(p, salvage);
    assert.equal(p[stock], 1);
    assert.equal(g.w.walls.length, 0);
    g.build(p, c);
    p[stock] = capacity;
    g.build(p, salvage);
    assert.equal(p[stock], capacity);
    if (hp > 1) {
      g.build(p, c);
      g.w.walls[0].hp--;
      g.build(p, salvage);
      assert.equal(g.w.walls.length, 0);
      assert.equal(p[stock], capacity - 1);
    }
  }
});

test("new zombie variants arrive gradually and late waves have more of each special type", () => {
  const mix = (wave) => {
    const counts = variants.map(() => 0);
    for (let i = 0; i < 100; i++) counts[zombieKind(wave, i)]++;
    return counts;
  };
  assert.deepEqual(mix(1), [100, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(mix(2), mix(1));
  assert.deepEqual(
    variants.map((v) => v.wave),
    [1, 3, 5, 8, 12, 4, 7, 10],
  );
  assert.ok(variants[0].stepTicks >= 2 * variants[1].stepTicks);
  assert.equal(variants[1].stepTicks, 8);
  const late = mix(50);
  assert.ok(late[0] > 0 && late[0] < 20);
  for (const [kind, type] of variants.entries()) {
    if (kind) {
      assert.equal(mix(type.wave - 1)[kind], 0);
      assert.equal(mix(type.wave)[kind], kind === COLOSSUS ? 1 : 4);
      assert.ok(late[kind] > mix(type.wave)[kind]);
    }
    const g = new Game();
    clear(g);
    g.w.wave = type.wave;
    g.startWave();
    assert.ok(
      g.w.zombies.some((z) => z.kind === kind),
      type.name + " missing on debut",
    );
    for (const z of g.w.zombies) assert.ok(variants[z.kind].wave <= type.wave);
  }
});

test("each zombie keeps its health, pace, bite and wall damage at debut and in wave 1000", () => {
  for (const [kind, type] of variants.entries()) {
    for (const wave of [type.wave, 1000]) {
      const g = new Game();
      clear(g);
      g.w.wave = wave;
      g.startWave();
      const spawned = g.w.zombies.find((z) => z.kind === kind);
      assert.equal(spawned.hp, type.hp);
      clear(g);
      g.w.spawning = 1;
      g.w.countdown = 100;
      const p = g.w.players[0];
      p.inv = 0;
      zombie(g, CX + (kind === COLOSSUS ? 2 : 1), CY, type.hp, kind);
      g.step({});
      assert.equal(p.health, 100 - type.bite);
      const hit = g.events.find((event) => event.type === "ouch");
      const extra = kind === COLOSSUS ? S / 2 : 0;
      assert.deepEqual([hit.tx, hit.ty], [coord(g.w.zombies[0].x) + extra, coord(CY) + extra]);
      assert.equal(g.w.zombies[0].delay, type.stepTicks);
      clear(g);
      g.place(CX, CY + 1);
      if (kind === COLOSSUS) zombie(g, CX, CY + 2, type.hp, kind);
      else zombie(g, CX + 1, CY + 1, type.hp, kind);
      g.step({});
      assert.equal(g.w.walls[0].hp, WALL_HP - type.force);
      clear(g);
      zombie(g, CX + (kind === COLOSSUS ? 6 : 5), CY, type.hp, kind);
      g.step({});
      const z = g.w.zombies[0],
        first = z.moved;
      for (let n = 1; n < type.stepTicks; n++) g.step({});
      assert.equal(z.moved, first);
      g.step({});
      assert.equal(z.moved - first, type.stepTicks);
    }
  }
});

test("mixed waves, late joins, equipment and ammo survive a network snapshot", () => {
  const g = new Game();
  clear(g);
  g.w.wave = 15;
  g.startWave();
  g.step({ 1: { ...idle(), slot: UZI, fire: 1, ax: 180 } });
  g.addPlayer(2);
  g.step({ 2: { ...idle(), slot: FORTIFIED, action: 1, ax: -48 } });
  const copy = new Game([], 0, JSON.parse(JSON.stringify(g.w)));
  for (let i = 0; i < 180; i++) {
    const frame = {
      1: { ...idle(), slot: UZI, fire: 2 },
      2: { ...idle(), slot: i % 4, fire: 2 },
    };
    g.step(frame);
    copy.step(frame);
    assert.equal(checksum(g.w), checksum(copy.w));
  }
  verify(copy);
  assert.deepEqual(g.w, copy.w);
});

test("manual aim reaches a distant target that auto-fire leaves alone", () => {
  const g = new Game();
  clear(g);
  zombie(g, CX + 14, CY, 1);
  g.step({ 1: { ...idle(), fire: 2 } });
  assert.equal(g.w.kills, 0);
  g.step({ 1: { ...idle(), ax: 200, fire: 1 } });
  assert.equal(g.w.kills, 1);
});

test("each of 20 opening layouts can finish the wave without a stuck enemy", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const g = new Game([1], seed);
    g.step({}, true);
    for (let n = 0; n < 75 * HZ && g.w.wave === 1 && !g.w.over; n++) g.step({ 1: { ...idle(), fire: 2 } });
    assert.equal(g.w.wave, 2, "seed " + seed);
    assert.equal(g.w.kills, waveBudget(1, 1));
    assert.equal(g.w.intermission, 0);
    verify(g);
  }
});

test("each new slot unlocks on its wave clear, with no early access", () => {
  const g = new Game([1, 2]);
  const w = g.w;
  for (const slot of [SHOTGUN, SPIKES, BAZOOKA, BLAST_WALL, MINIGUN, FLAMETHROWER, SNIPER, TURRET]) {
    clear(g);
    const item = equipment[slot];
    assert.equal(cleared(w), item.after - 1);
    const cmd = {
      ...idle(),
      slot,
      ax: 48,
      ...("hp" in item ? { action: 1 } : { fire: 1 }),
    };
    g.step({ 2: cmd });
    assert.equal(w.players[1].slot, PISTOL);
    const p = w.players[1];
    assert.equal(p[item.stock], slot === TURRET ? 0 : item.capacity);
    assert.equal(w.walls.length + w.rockets.length, 0);
    assert.ok(!g.events.some((e) => e.type === "fire"));
    assert.equal(cleared(w), item.after);
    assert.equal(w.intermission, 0);
    if (slot === TURRET) g.pickup(p, p.x, p.y);
    const before = p[item.stock];
    p.cool = 0;
    g.step({ 2: cmd });
    assert.equal(p.slot, slot);
    if ("hp" in item) assert.equal(w.walls[0].kind, slot);
    assert.equal(p[item.stock], before - 1);
    g.step({});
    assert.equal(cleared(w), item.after);
    g.step({ 2: { ...idle(), slot: PISTOL } });
  }
  g.addPlayer(3);
  assert.equal(w.players[2].fuel, equipment[FLAMETHROWER].capacity);
  assert.equal(w.players[2].rounds, equipment[SNIPER].capacity);
  g.step({ 3: { ...idle(), slot: MINIGUN, fire: 1, ax: 100 } });
  assert.equal(w.players[2].belt, equipment[MINIGUN].capacity - 1);
  assert.equal(cleared(new Game().w), 0);
});

test("shotgun hits a fan, spends one shell, and leaves distant and friendly targets alone", () => {
  const g = new Game([1, 2]);
  clear(g);
  g.w.wave = 2;
  const [p, ally] = g.w.players;
  ally.x = coord(CX + 2);
  ally.y = p.y;
  g.place(CX + 3, CY, FORTIFIED);
  for (const dy of [-3, -2, -1, 0, 1, 2, 3]) zombie(g, CX + 8, CY + dy);
  zombie(g, CX + 14, CY);
  zombie(g, CX - 4, CY);
  g.step({ 1: { ...idle(), slot: SHOTGUN, fire: 1, ax: 180 } });
  assert.equal(g.events.filter((e) => e.type === "fire").length, 7);
  assert.equal(p.shells, equipment[SHOTGUN].capacity - 1);
  assert.equal(p.kills, 7);
  assert.equal(g.w.zombies.length, 2);
  assert.equal(ally.health, 100);
  assert.equal(g.w.walls[0].hp, equipment[FORTIFIED].hp);
  verify(g);
});

test("the flamethrower uses one fuel to damage a close group and falls back to the minigun", () => {
  const g = new Game([1, 2]);
  clear(g);
  g.w.wave = 7;
  const [p, ally] = g.w.players;
  Object.assign(p, { x: coord(CX), y: coord(CY) + 5, fuel: 1 });
  Object.assign(ally, { x: coord(CX + 3), y: p.y, inv: 0 });
  g.place(CX + 1, CY, FORTIFIED);
  const inRange = [[5, 0], [6, 1], [7, 1]];
  const safe = [[7, 0], [9, 0], [4, 1], [-3, 0]];
  for (const [x, y] of [...inRange, ...safe]) zombie(g, CX + x, CY + y, 3, 2);
  for (const z of g.w.zombies) z.delay = 50;
  const scenery = CX + 6 + COLS * CY;
  const prior = terrain[scenery];
  terrain[scenery] = 1;
  try {
    g.step({ 1: { ...idle(), slot: FLAMETHROWER, fire: 1, ax: 120 } });
  } finally {
    terrain[scenery] = prior;
  }
  assert.deepEqual(g.w.zombies.map((z) => z.hp), [2, 2, 2, 3, 3, 3, 3]);
  assert.equal(ally.health, 100);
  assert.equal(g.w.walls[0].hp, equipment[FORTIFIED].hp);
  assert.deepEqual([p.fuel, p.gun, p.slot, p.belt], [0, MINIGUN, MINIGUN, equipment[MINIGUN].capacity]);
  assert.equal(g.events.filter((e) => e.type === "fire" && e.gun === FLAMETHROWER).length, 1);
});

test("flamethrower auto-fire waits until a zombie enters range", () => {
  const g = new Game();
  clear(g);
  g.w.wave = 7;
  const [p] = g.w.players;
  const { range, capacity } = equipment[FLAMETHROWER];
  zombie(g, CX + range / S + 1, CY);
  g.w.zombies[0].delay = 50;
  const command = { ...idle(), slot: FLAMETHROWER, fire: 2 };
  g.step({ 1: command });
  assert.equal(p.fuel, capacity);
  assert.equal(p.kills, 0);
  zombie(g, CX + 4, CY);
  g.step({ 1: command });
  assert.equal(p.fuel, capacity - 1);
  assert.equal(p.kills, 1);
});

test("a spike wall takes wear, hurts its attacker once and credits its builder", () => {
  const g = new Game([1, 2]);
  clear(g);
  g.w.wave = 3;
  const [p] = g.w.players;
  const cmd = { ...idle(), slot: SPIKES, ax: 24, action: 1 };
  zombie(g, CX + 3, CY);
  zombie(g, CX + 10, CY);
  g.step({ 1: cmd });
  const wall = g.w.walls[0];
  assert.equal(wall.hp, equipment[SPIKES].hp - variants[0].force);
  assert.equal(p.kills, 1);
  assert.equal(g.w.kills, 1);
  assert.equal(g.w.zombies.length, 1);
  g.step({ 1: cmd });
  assert.equal(wall.hp, equipment[SPIKES].hp);
  g.step({ 1: { ...cmd, action: 2 } });
  assert.deepEqual(counts(p), [16, 12, 7, 4, 0, 3]);
  verify(g);
});

test("rocket hits the first crowd, survives a mid-flight join and lights only blast walls", () => {
  const g = new Game([1, 2]);
  clear(g);
  const w = g.w,
    [p, guest] = w.players;
  w.wave = 5;
  guest.x = coord(CX + 2);
  guest.y = p.y;
  p.inv = guest.inv = 0;
  g.place(CX + 3, CY, FORTIFIED);
  g.place(CX + 8, CY + 3, BLAST_WALL, 2);
  zombie(g, CX + 6, CY, 5, 3);
  zombie(g, CX + 7, CY - 2);
  zombie(g, CX + 10, CY + 1);
  zombie(g, CX + 18, CY);
  for (const z of w.zombies) z.delay = 200;
  g.step({ 1: { ...idle(), slot: BAZOOKA, fire: 1, ax: 220 } });
  assert.equal(w.rockets.length, 1);
  assert.equal(p.rockets, equipment[BAZOOKA].capacity - 1);
  assert.equal(w.kills, 0);
  g.addPlayer(3);
  const copy = new Game([], 0, JSON.parse(JSON.stringify(w)));
  copy.w.rockets[0].end++;
  assert.notEqual(checksum(w), checksum(copy.w));
  copy.w.rockets[0].end--;
  for (let t = 0; t < 5; t++) {
    g.step({});
    copy.step({});
    assert.equal(checksum(w), checksum(copy.w));
  }
  assert.equal(p.kills, 3);
  assert.equal(w.rockets.length, 0);
  assert.equal(w.walls[0].hp, equipment[FORTIFIED].hp);
  assert.ok(w.walls[1].fuse > w.tick);
  assert.deepEqual(
    w.players.map((a) => a.health),
    [100, 100, 100],
  );
  assert.deepEqual(w, copy.w);
  verify(g);
});

test("blast walls chain in order, never double-pay, and survive a builder leaving", () => {
  const g = new Game([1, 2]);
  clear(g);
  const w = g.w;
  w.wave = 5;
  const fuse = equipment[BLAST_WALL].fuse;
  for (const dx of [2, 6, 10]) g.place(CX + dx, CY, BLAST_WALL, 2);
  for (const dx of [3, 5, 8, 12]) zombie(g, CX + dx, CY);
  for (const z of w.zombies.slice(1)) z.delay = 200;
  g.step({});
  assert.equal(w.walls[0].fuse, w.tick + fuse);
  assert.equal(w.walls[1].fuse, 0);
  assert.ok(g.plan(w.players[0], { ...idle(), ax: 24, action: 2 }).error);
  g.leave(2);
  const copy = new Game([], 0, JSON.parse(JSON.stringify(w)));
  copy.w.walls[0].fuse++;
  assert.notEqual(checksum(w), checksum(copy.w));
  copy.w.walls[0].fuse--;
  const bursts = [];
  for (let t = 1; t <= fuse * 3; t++) {
    g.step({});
    copy.step({});
    assert.equal(checksum(w), checksum(copy.w));
    if (g.events.some((e) => e.type === "burst")) bursts.push(t);
  }
  assert.deepEqual(bursts, [fuse, 2 * fuse, 3 * fuse]);
  assert.equal(w.walls.length, 0);
  assert.equal(w.kills, 4);
  assert.equal(w.players[0].barricades, equipment[BARRICADE].capacity);
  assert.equal(w.players[0].kills, 0);
  assert.equal(w.players[0].health, 100);
  verify(g);
});

test("each gun steps down even with every higher gun loaded, and refills independently", () => {
  for (const [slot, next] of [
    [UZI, PISTOL],
    [SHOTGUN, UZI],
    [BAZOOKA, SHOTGUN],
    [MINIGUN, BAZOOKA],
    [FLAMETHROWER, MINIGUN],
    [SNIPER, FLAMETHROWER],
    [LAUNCHER, SNIPER],
  ]) {
    const g = new Game([1, 2]);
    clear(g);
    const w = g.w,
      [p, ally] = w.players;
    const item = equipment[slot];
    w.wave = 16;
    w.spawning = 1;
    w.countdown = 120;
    p[item.stock] = 1;
    g.step({ 1: { ...idle(), slot, ax: 160, fire: 1 } });
    assert.equal(p[item.stock], 0);
    assert.equal(p.slot, next);
    assert.equal(p.gun, next);
    for (const ammo of ["ammo", "shells", "rockets", "belt", "fuel", "rounds", "drum", "grenades"]) {
      if (ammo !== item.stock) assert.equal(p[ammo], ally[ammo]);
    }
    assert.equal(ally[item.stock], item.capacity);
    w.spawning = 0;
    for (let n = 0; n < 20 && w.wave === 16; n++) g.step({});
    assert.equal(w.wave, 17);
    assert.equal(p[item.stock], item.refill);
  }
});

test("ammo fallback skips locked and empty slots, including on repeated input and prediction", () => {
  const g = new Game();
  clear(g);
  const [p] = g.w.players;
  for (const [wave, slot, next] of [
    [1, UZI, PISTOL],
    [2, UZI, PISTOL],
    [4, UZI, PISTOL],
    [6, MINIGUN, BAZOOKA],
    [6, BAZOOKA, SHOTGUN],
    [6, SHOTGUN, PISTOL],
  ]) {
    g.w.wave = wave;
    p.cool = 0;
    p[equipment[slot].stock] = 1;
    const predicted = { ...p };
    const fire = { ...idle(), slot, ax: 120, fire: 1 };
    g.control(predicted, fire, []);
    g.control(p, fire);
    for (const actor of [p, predicted]) {
      assert.equal(actor.gun, next);
      assert.equal(actor.slot, next);
      assert.equal(actor[equipment[slot].stock], 0);
      g.control(actor, { ...fire, fire: 0 });
      assert.equal(actor.slot, next, "an older selection must not undo the switch");
    }
    g.control(p, { ...idle(), slot: PISTOL });
    assert.equal(p.gun, PISTOL, "can still equip the pistol by choice");
  }
});

test("manual fire still in flight for an exhausted gun cannot spend the next gun's ammo", () => {
  const g = new Game();
  clear(g);
  g.w.wave = 6;
  const [p] = g.w.players;
  p.belt = 1;
  const fire = { ...idle(), slot: MINIGUN, ax: 160, fire: 1 };
  for (let i = 0; i < 10; i++) g.control(p, fire);
  assert.equal(p.gun, BAZOOKA);
  assert.equal(p.rockets, equipment[BAZOOKA].capacity);
  g.control(p, { ...fire, slot: BAZOOKA });
  assert.equal(p.rockets, equipment[BAZOOKA].capacity - 1);
});

test("empty selected grenades switch guns, quick throws and auto-fire preserve a defense", () => {
  const g = new Game();
  clear(g);
  const [p] = g.w.players;
  g.w.wave = 4;
  p.grenades = 1;
  g.control(p, { ...idle(), slot: GRENADE, ax: 99, action: 3 });
  assert.equal(p.slot, UZI);
  assert.equal(p.gun, UZI);
  g.control(p, { ...idle(), slot: BAZOOKA });
  p.grenades = 1;
  g.control(p, { ...idle(), slot: BARRICADE, ax: 99, action: 3 });
  assert.equal(p.slot, BARRICADE);
  assert.equal(p.grenades, 0);
  p.rockets = 1;
  zombie(g, CX + 3, CY);
  g.indexCombat();
  g.control(p, { ...idle(), slot: BARRICADE, fire: 2 });
  assert.equal(p.rockets, 0);
  assert.equal(p.slot, BARRICADE);
  assert.equal(p.gun, SHOTGUN);
});

test("the horde can go around a distant wall, then still attack a closed camp after resync", () => {
  const g = new Game();
  clear(g);
  zombie(g, CX + 11, CY);
  g.paths(g.w.players);
  g.place(CX + 10, CY);
  const far = g.w.walls[0];
  for (let t = 0; t < 6 * variants[0].stepTicks; t++) g.step({});
  assert.equal(far.hp, WALL_HP);
  assert.ok(g.w.zombies[0].x < far.x);
  for (const sign of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      g.place(CX + sign * 2, CY + i);
      g.place(CX + i, CY + sign * 2);
    }
  }
  const copy = new Game([], 0, structuredClone(g.w));
  for (let t = 0; t < 12 * variants[0].stepTicks; t++) {
    g.step({});
    copy.step({});
  }
  assert.ok(g.w.walls.slice(1).some((w) => w.hp < WALL_HP));
  assert.equal(g.w.players[0].health, 100);
  assert.deepEqual(g.w, copy.w);
});

test("a spike wall cannot pay for itself forever, even against lone walkers", () => {
  const g = new Game();
  clear(g);
  g.w.wave = 3;
  const [p] = g.w.players;
  p.spikes = 1;
  p.barricades = 0;
  const cmd = { ...idle(), slot: SPIKES, ax: 2 * S, action: 1 };
  g.build(p, cmd);
  g.w.spawning = 1;
  g.w.countdown = 500;
  for (let i = 0; i < 9; i++) {
    zombie(g, CX + 3, CY);
    g.step({});
  }
  assert.equal(p.kills, 9);
  assert.deepEqual([p.barricades, p.spikes], [0, 0]);
  assert.equal(g.construct(p, cmd), "No spike walls left");
  zombie(g, CX + 3, CY);
  g.step({});
  assert.equal(g.w.walls.length, 0);
  assert.equal(p.kills, 10);
  assert.deepEqual([p.barricades, p.spikes], [1, 0]);
});

test("each player refills unlocked defenses independently up to the limit for each type", () => {
  const g = new Game([1, 2]);
  clear(g);
  const [a, b] = g.w.players;
  assert.deepEqual(counts(a), [16, 12, 8, 4, 0, 3]);
  assert.deepEqual(counts(b), counts(a));
  for (const kind of defenseSlots) b[equipment[kind].stock] = 0;
  a.barricades--;
  g.step({});
  assert.deepEqual(counts(a), [16, 12, 8, 4, 0, 3]);
  assert.deepEqual(counts(b), [6, 2, 0, 0, 0, 1]);
  clear(g);
  g.w.wave = 5;
  g.step({});
  assert.deepEqual(counts(b), [12, 4, 1, 1, 0, 2]);
  g.leave(2);
  g.addPlayer(3);
  assert.deepEqual(counts(g.w.players[1]), [16, 12, 8, 4, 0, 3]);
});

test("each ten kills earn only the killer a barricade, up to 16", () => {
  const g = new Game([1, 2]);
  clear(g);
  const [a, b] = g.w.players;
  b.barricades = 0;
  a.fortified = a.spikes = a.blastWalls = a.turrets = a.snares = 0;
  for (let i = 1; i <= 20; i++) {
    if (i === 6) g.build(a, { ...idle(), slot: BARRICADE, ax: -3 * S, action: 1 });
    zombie(g, CX + 4, CY);
    g.damageZombie(g.w.zombies.pop(), 1, a);
    assert.equal(a.barricades, i >= 6 && i < 10 ? 15 : 16);
  }
  assert.deepEqual(counts(a), [16, 0, 0, 0, 0, 0]);
  assert.deepEqual(counts(b), [0, 12, 8, 4, 0, 3]);
});
test("repair is open to everyone but salvage belongs to the builder", () => {
  const g = new Game([1, 2]);
  clear(g);
  const [a, b] = g.w.players;
  const build = { ...idle(), slot: BARRICADE, ax: 48, action: 1 };
  g.build(a, build);
  const wall = g.w.walls[0];
  const other = { ...build, ax: coord(wall.x) - b.x, ay: coord(wall.y) - b.y };
  wall.hp -= 50;
  g.build(b, other);
  assert.equal(wall.hp, WALL_HP);
  assert.deepEqual([a.barricades, b.barricades], [15, 15]);
  g.build(b, { ...other, action: 2 });
  assert.equal(g.events.at(-1).msg, "Only the builder can salvage");
  assert.deepEqual(g.w.walls, [wall]);
  g.build(a, { ...build, action: 2 });
  assert.deepEqual([a.barricades, b.barricades], [16, 15]);
  assert.equal(g.w.walls.length, 0);
});

test("every first kill drops a crate at the victim, even when it finishes a wave", () => {
  for (let seed = 0; seed < 100; seed++) {
    const g = new Game([1], seed);
    clear(g);
    const w = g.w;
    const [p] = w.players;
    zombie(g, CX + 4, CY);
    g.step({ 1: { ...idle(), ax: 80, fire: 1 } });
    assert.equal(w.kills, 1);
    assert.deepEqual(w.crates, [{ x: coord(CX + 4), y: coord(CY), end: w.tick + CRATE_TICKS }]);
    assert.equal(w.wave, 2);
    const reference = new Game([1], seed);
    reference.w.wave = 2;
    reference.startWave();
    assert.equal(w.seed, reference.w.seed, "loot never changes the spawn generator");
    assert.equal(g.plan(p, { ...idle(), ax: 4 * S, slot: BARRICADE }).error, "Space blocked");
    for (let t = 0; t < 18 && w.crates.length; t++) g.step({ 1: { ...idle(), dx: 1 } });
    assert.equal(w.crates.length, 0);
    assert.equal(p.rapid, RAPID_TICKS);
    g.step({});
    assert.equal(p.rapid, RAPID_TICKS - 1);
  }
});

test("stronger zombies have higher independent chances before spacing and capacity limits", () => {
  let prior = 0;
  for (const kind of [0, 1, 5, 2, 6, 3, 4, COLOSSUS]) {
    const type = variants[kind];
    let count = 0;
    for (let id = 1; id <= 50000; id++) if (dropsCrate(98242, id, kind)) count++;
    assert.ok(count > prior);
    assert.ok(Math.abs(count / 500 - type.drop) < 0.6, type.name);
    prior = count;
  }
  assert.equal(crateLimit({ peak: 1 }), 3);
  assert.ok(crateLimit({ peak: 1000 }) <= 16);
});

test("walking past a crate one row away collects it once, but a wider pass misses", () => {
  for (const gap of [S, -S, 16, 17]) {
    const g = new Game();
    clear(g);
    const { w } = g;
    const [p] = w.players;
    w.spawning = 1;
    w.countdown = 1000;
    p.y += gap;
    w.crates.push({ x: p.x + 2 * S, y: coord(CY), end: CRATE_TICKS });
    for (let t = 0; t < 16; t++) g.step({ 1: { ...idle(), dx: 1 } });
    const collected = Math.abs(gap) <= 16 ? 1 : 0;
    assert.equal(p.looted, collected, "passing at " + gap + " pixels");
    assert.equal(w.packs, collected);
    assert.equal(w.crates.length, 1 - collected);
  }
});

test("a real barrier stops a pickup, and an unclaimed drop expires at twelve seconds", () => {
  const g = new Game();
  clear(g);
  const w = g.w;
  const [p] = w.players;
  w.spawning = 1;
  w.countdown = 1000;
  g.place(CX + 2, CY);
  zombie(g, CX + 3, CY);
  g.step({ 1: { ...idle(), ax: 80, fire: 1 } });
  assert.equal(w.crates.length, 1);
  for (let t = 1; t < 12 * HZ; t++) g.step({ 1: { ...idle(), dx: 1 } });
  assert.equal(w.crates.length, 1);
  assert.ok(p.x < coord(CX + 2));
  g.step({});
  assert.equal(w.crates.length, 0);
  assert.ok(!p.rapid);
});

test("the first living player to run over a crate gets the full ammo bonus for unlocked gear", () => {
  const g = new Game([1, 2, 3]);
  clear(g);
  const w = g.w;
  w.wave = 4;
  w.spawning = 1;
  w.countdown = 1000;
  const [down, first, second] = w.players;
  for (const p of w.players)
    Object.assign(p, {
      x: coord(CX),
      y: coord(CY),
      health: 52,
      ammo: 0,
      shells: 19,
      grenades: 0,
      rockets: 0,
      belt: 0,
    });
  down.health = 0;
  const step = { ...idle(), dx: 1 };
  w.crates.push({ x: first.x + S, y: first.y, end: CRATE_TICKS });
  const original = structuredClone(w);
  g.control({ ...first }, step, []);
  assert.deepEqual(w, original, "prediction cannot spend a pickup");
  g.step({ 1: step, 2: step, 3: step });
  assert.equal(g.events.filter((e) => e.type === "pickup").length, 1);
  assert.equal(w.crates.length, 0);
  assert.equal(first.health, 52 + CRATE_HEALTH);
  assert.equal(first.ammo, 32);
  assert.equal(first.grenades, 2);
  assert.equal(first.shells, 20);
  assert.equal(first.rockets, 2);
  assert.equal(first.belt, 0, "locked equipment gets nothing");
  assert.equal(first.rapid, RAPID_TICKS);
  assert.ok(!down.rapid && !second.rapid);
  assert.equal(second.ammo, 4);
  assert.equal(second.health, 52);
  // A second pickup refreshes the timer without stacking or overhealing.
  w.wave = 6;
  w.crates.push({ x: coord(CX + 2), y: first.y, end: CRATE_TICKS });
  for (let i = 0; i < 4 && w.crates.length; i++) g.step({ 2: step });
  assert.equal(first.looted, 2);
  assert.equal(first.health, 100);
  assert.equal(first.belt, 84);
  assert.equal(first.shells, 20);
  assert.equal(second.ammo, 8);
  assert.equal(second.shells, 20);
  assert.equal(second.belt, 10);
  assert.equal(second.grenades + second.rockets, 0);
  assert.equal(first.rapid, RAPID_TICKS);
  assert.equal(second.health, 52);
});

test("a gold crate restocks each unlocked defense even when ammo and health are full", () => {
  const g = new Game([1, 2]);
  clear(g);
  const w = g.w;
  const [p, other] = w.players;
  w.spawning = 1;
  w.countdown = 1000;
  for (const kind of defenseSlots) p[equipment[kind].stock] = other[equipment[kind].stock] = 0;
  for (const [wave, expected] of [
    [1, [6, 2, 0, 0, 0, 1]],
    [3, [12, 4, 1, 0, 0, 2]],
    [5, [16, 6, 2, 1, 0, 3]],
    [9, [16, 8, 3, 2, 1, 3]],
  ]) {
    w.wave = wave;
    w.crates.push({ x: p.x + S, y: p.y, end: w.tick + CRATE_TICKS });
    g.step({ 1: { ...idle(), dx: 1 } });
    assert.deepEqual(counts(p), expected);
    assert.deepEqual(counts(other), [0, 0, 0, 0, 0, 0]);
    assert.equal(g.events.find((e) => e.type === "pickup").msg, wave === 9 ? "+Defenses  +Turret" : "+Defenses");
  }
  assert.equal(p.looted, 4);
  assert.equal(p.rapid, RAPID_TICKS);
});

test("personal, shared and wave supplies stop at each carry limit", () => {
  const g = new Game([1, 2]);
  clear(g);
  const w = g.w;
  w.wave = 16;
  const [collector, teammate] = w.players;
  const supplies = equipment.filter((e) => "shared" in e);
  for (const kind of defenseSlots) collector[equipment[kind].stock] = 0;
  for (const item of supplies) {
    collector[item.stock] = 0;
    teammate[item.stock] = item.capacity - 1;
  }
  g.pickup(collector, collector.x, collector.y);
  assert.equal(g.events.at(-1).msg, "+Ammo  +Defenses  +Turret");
  assert.deepEqual(counts(collector), [6, 2, 1, 1, 1, 1]);
  for (const item of supplies) {
    assert.equal(collector[item.stock], item.crate);
    assert.equal(teammate[item.stock], item.capacity - Number(!item.shared));
  }
  for (let i = 0; i < 30; i++) g.pickup(collector, collector.x, collector.y);
  assert.equal(g.events.at(-1).msg, "Supplies full");
  assert.deepEqual(
    counts(collector),
    defenseSlots.map((id) => equipment[id].capacity),
  );
  assert.equal(collector.rapid, RAPID_TICKS);
  for (const item of supplies) {
    assert.equal(collector[item.stock], item.capacity);
    assert.equal(teammate[item.stock], item.capacity - Number(!item.shared));
    teammate[item.stock] = item.capacity - 1;
  }
  g.step({});
  assert.equal(w.wave, 17);
  assert.equal(w.intermission, 0);
  assert.equal(teammate.turrets, 0);
  for (const item of supplies) {
    assert.equal(collector[item.stock], item.capacity);
    assert.equal(teammate[item.stock], item.capacity);
  }
  // Old team bonuses cannot be banked and claimed after firing.
  teammate.ammo--;
  g.catchUpPacks(teammate);
  assert.equal(teammate.ammo, equipment[UZI].capacity - 1);
});

test("rapid fire lasts five combat seconds for manual aim and Space, then returns to normal", () => {
  for (const fire of [1, 2]) {
    const g = new Game();
    clear(g);
    const w = g.w;
    const [p] = w.players;
    zombie(g, CX + 6, CY, 1000, 3);
    w.zombies[0].delay = 1000;
    p.rapid = RAPID_TICKS;
    const shots = [];
    for (let t = 0; t < RAPID_TICKS + 40; t++) {
      g.step({ 1: { ...idle(), fire, ax: 100 } });
      if (g.events.some((e) => e.type === "fire")) shots.push(t);
    }
    const interval = fire === 1 ? equipment[PISTOL].manual : equipment[PISTOL].auto;
    assert.equal(shots[1] - shots[0], interval / 2);
    assert.equal(shots.at(-1) - shots.at(-2), interval);
    assert.equal(p.rapid, 0);
  }
});

test("wall edits after the horde found a detour match a fresh map on every tile", () => {
  const g = new Game();
  clear(g);
  g.place(CX + 10, CY);
  for (let i = 0; i < 8; i++) {
    if (i < 4) g.place(CX - 6 + 3 * i, CY - 8);
    else g.remove(g.w.walls.at(-1));
    const replica = new Game([], 0, structuredClone(g.w));
    for (const game of [g, replica]) game.paths(game.w.players);
    assert.deepEqual(g.detour, replica.detour);
    assert.deepEqual(g.distance, replica.distance);
  }
});

test("rapid fire doubles even the fastest gun, stops at empty and never doubles movement", () => {
  const g = new Game();
  clear(g);
  const w = g.w;
  const [p] = w.players;
  w.wave = 6;
  w.spawning = 1;
  w.countdown = 100;
  const start = p.x;
  p.belt = 3;
  p.rapid = RAPID_TICKS;
  const frame = { 1: { ...idle(), slot: MINIGUN, fire: 1, ax: 80, dx: 1 } };
  g.step(frame);
  assert.equal(p.x, start + 3);
  assert.equal(p.belt, 1);
  assert.equal(g.events.filter((e) => e.type === "fire").length, 2);
  g.step(frame);
  assert.equal(p.belt, 0);
  assert.equal(p.gun, BAZOOKA);
  assert.equal(g.events.filter((e) => e.type === "fire").length, 1);
});

test("fast combos get a few spaced crates, slow kills roll normally, and the cooldown resets", () => {
  const run = (gap) => {
    const g = new Game();
    clear(g);
    const w = g.w;
    for (let i = 0; i < 32; i++) {
      while (dropsCrate(w.seed, w.nextId, 0)) w.nextId++;
      zombie(g, CX + 3 + 4 * (i % 4), CY + Math.floor(i / 4));
      g.damageZombie(w.zombies.pop(), 1, w.players[0]);
      w.tick += gap;
    }
    return g;
  };
  assert.equal(run(3 * HZ).w.crates.length, 1);
  const g = run(0);
  assert.equal(g.w.crates.length, 3);
  g.w.crates = [];
  for (let i = 0; i < 25; i++) {
    zombie(g, CX + 4, CY);
    g.damageZombie(g.w.zombies.pop(), 1, g.w.players[0]);
  }
  assert.equal(g.w.crates.length, 0, "emptying the arena does not bypass the cooldown");
  g.w.tick += 8 * HZ;
  zombie(g, CX + 5, CY, 1, COLOSSUS);
  g.damageZombie(g.w.zombies.pop(), 1, g.w.players[0]);
  assert.equal(g.w.crates.length, 1);
});

test("two lucky rolls share a cooldown and a new teammate shortens the gap immediately", () => {
  const g = new Game();
  clear(g);
  const w = g.w;
  const kill = (x) => {
    while (!dropsCrate(w.seed, w.nextId, 4)) w.nextId++;
    zombie(g, x, CY, 1, 4);
    g.damageZombie(w.zombies.pop(), 1, w.players[0]);
  };
  w.tick = 15;
  kill(CX + 3);
  kill(CX + 7);
  assert.equal(w.crates.length, 1);
  w.tick += 6 * HZ;
  kill(CX + 7);
  assert.equal(w.crates.length, 1);
  g.addPlayer(2);
  kill(CX + 4);
  assert.equal(w.crates.length, 1, "keep space between nearby crates");
  kill(CX + 7);
  assert.equal(w.crates.length, 2);
});
