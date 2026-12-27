import { COLOSSUS, LASHER, BLOATER, variants, wideCells } from "../src/infected.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  props,
  COLS,
  ROWS,
  HZ,
  S,
  ACTIVE_LIMIT,
  coord,
  grid,
  idle,
  equipment,
  waveBudget,
  BAZOOKA,
  BLAST_WALL,
  TURRET,
  BARRICADE,
  KILLS_PER_BARRICADE,
  FORTIFIED,
  PISTOL,
  SNIPER,
  LAUNCHER,
  SNARE,
  UZI,
  GRENADE,
  FLAMETHROWER,
} from "../src/game.ts";
import { Directory } from "../src/regions/layout.ts";
import { Sector } from "../src/regions/sector.ts";
import { splitWorld, score, rowCount, occupiedPlayerTiles } from "../src/regions/state.ts";
import { fold, settleCopies } from "../src/regions/recovery.ts";

const capacity = equipment[BARRICADE].capacity;
const fighter = (p, x, y) => Object.assign(p, { x: coord(x), y: coord(y), inv: 0 });
function zombie(w, x, y, hp = 1, delay = 50) {
  const z = { id: w.nextId++, kind: hp > 1 ? 2 : 0, x, y, from: x + y * COLS, moved: -30, delay, hp, hit: 0 };
  w.zombies.push(z);
  w.spawned++;
  return z;
}
function setup(edit = () => {}, n = 2, split = 42) {
  const w = new Game([1, 2], 123).w;
  w.walls = [];
  w.intermission = 0;
  w.wave = 6;
  w.tick = 180;
  fighter(w.players[0], 38, 30);
  fighter(w.players[1], 46, 31);
  zombie(w, 75, 20, 1, 1000); // Keep the wave open until a test asks it to end.
  edit(w);
  // These scenarios cross at column 42, or at 28 and 56 with three owners.
  const cuts = n === 2 ? [0, split, COLS] : [0, 28, 56, COLS];
  const regions = Array.from({ length: n }, (_, i) => ({
    left: cuts[i],
    right: cuts[i + 1],
    top: 0,
    bottom: ROWS,
  }));
  const d = new Directory({
    regions,
    workers: [11, 12, 13, 14],
    seats: [
      [1, 0],
      [2, n - 1],
    ],
  });
  const parts = splitWorld(w, d);
  const sectors = parts.map((p, i) => new Sector(i, d, p));
  let inbox = parts.map(() => []),
    acks = parts.map(() => []);
  function step(input = {}, duplicates = false) {
    const ghosts = sectors.map((a) =>
      structuredClone({
        players: sectors.flatMap((b) => (b === a ? [] : b.w.players)),
        zombies: sectors.flatMap((b) => (b === a ? [] : b.w.zombies)),
        crates: sectors.flatMap((b) => (b === a ? [] : b.w.crates)),
        focus: parts[0].m.ledger.counts.map((c) => c.focus),
        space: sectors.map((s) => rowCount(s.w, s.m).space),
      }),
    );
    for (const s of sectors) {
      for (const [from, seq] of acks[s.area]) s.mail.acknowledge(from, seq);
      s.run(structuredClone(input), inbox[s.area], ghosts[s.area]);
    }
    inbox = parts.map(() => []);
    acks = parts.map(() => []);
    for (const s of sectors) {
      const { out, ack } = s.mail.batch();
      for (const e of out) {
        inbox[e.to].push(structuredClone(e));
        if (duplicates) inbox[e.to].push(structuredClone(e));
      }
      for (const [to, seq] of ack) acks[to].push([s.area, seq]);
    }
  }
  const recovered = () => fold(d, structuredClone(parts), [...d.seats.keys()]);
  const steps = (n, cmd = {}) => {
    for (let i = 0; i < n; i++) step(cmd, true);
  };
  return { d, parts, sectors, step, steps, recovered, initial: w };
}

test("a transfer survives failure before delivery, after delivery and before the ack", () => {
  const h = setup((w) => {
    const p = fighter(w.players[0], 41, 30);
    p.x += 5;
    p.health = 23;
    p.ammo = 19;
    p.barricades = 11;
    p.fortified = 5;
    p.spikes = 3;
    p.blastWalls = 1;
    p.kills = 12;
  });
  const expected = h.initial.players[0];
  h.step({ 1: { ...idle(), dx: 1, sample: 127 } });
  assert.equal(h.sectors[0].w.players.length, 0);
  assert.equal(h.parts[0].m.out.filter((e) => e.op.k === "arrive").length, 1);
  // Spawns must still avoid this player while neither area has a local copy.
  const protectedTiles = () => occupiedPlayerTiles(h.parts[0].w.players, h.parts[0].m);
  assert.deepEqual(protectedTiles(), [41 + 30 * COLS]);
  for (let n = 0; n < 5; n++) {
    const w = h.recovered();
    assert.equal(w.players.length, 2);
    assert.deepEqual(w.players[0], { ...expected, x: expected.x + 3, walk: n === 0 ? 1 : 0 });
    h.step({}, true);
  }
  assert.equal(h.sectors[1].stats.arrivals, 1);
  assert.deepEqual(protectedTiles(), []);
  assert.equal(h.parts[1].m.samples[1], 127);
});

test("players racing from both sides of a border win a single crate", () => {
  const h = setup((w) => {
    w.wave = 9;
    const a = fighter(w.players[0], 41, 30),
      b = fighter(w.players[1], 42, 31);
    a.x += 3;
    a.health = b.health = 40;
    a.ammo = b.ammo = 0;
    a.fortified = b.fortified = 0;
    w.crates = [{ x: coord(42), y: coord(30), end: w.tick + 200 }];
  });
  h.step({ 1: { ...idle(), dx: 1 }, 2: { ...idle(), dy: -1 } }, true);
  for (let i = 0; i < 5; i++) {
    const w = h.recovered();
    assert.equal(w.players.filter((p) => p.rapid).length, 1);
    for (const p of w.players) assert.equal(p.turrets, Number(!!p.rapid));
    for (const p of w.players) assert.equal(p.armor, p.rapid ? 10 : undefined);
    for (const p of w.players) assert.equal(p.fortified, p.rapid ? equipment[FORTIFIED].refill : 0);
    assert.deepEqual(
      w.players.map((p) => p.ammo).sort((a, b) => a - b),
      [4, 32],
    );
    assert.deepEqual(
      w.players.map((p) => p.packs),
      [1, 1],
    );
    assert.equal(
      w.players.reduce((n, p) => n + p.health, 0),
      105,
    );
    assert.equal(w.crates.length, 0);
    h.step({}, true);
  }
});
test("a close pass along an area border collects a neighboring crate exactly once", () => {
  const h = setup((w) => {
    fighter(w.players[0], 41, 28);
    w.crates = [{ x: coord(42), y: coord(30), end: w.tick + 200 }];
  });
  // One tile sideways and one tile above the crate is still too far.
  const walk = { 1: { ...idle(), dy: 1 } };
  h.steps(4, walk);
  h.steps(3);
  assert.equal(h.recovered().crates.length, 1);
  // One more step puts the player 12 pixels across and 9 up, exactly 15 away.
  h.step(walk, true);
  h.steps(5);
  const w = h.recovered();
  assert.equal(w.crates.length, 0);
  assert.equal(w.packs, 1);
  assert.equal(w.players[0].looted, 1);
  assert.equal(w.players[0].armor, 10);
  assert.equal(h.d.player(w.players[0]), 0);
});

test("a remote crate claim follows the player without granting the bonus twice", () => {
  const h = setup((w) => {
    const a = fighter(w.players[0], 41, 30);
    a.x += 5;
    a.health = 40;
    a.looted = 2;
    a.armor = 4;
    a.ammo = 42;
    a.barricades = a.spikes = a.blastWalls = 0;
    a.fortified = w.players[1].fortified = 2;
    w.players[1].ammo = 59;
    w.crates = [{ x: coord(42), y: coord(30), end: w.tick + 200 }];
  });
  h.step({ 1: { ...idle(), dx: 1 } }, true);
  for (let i = 0; i < 6; i++) {
    const w = h.recovered();
    assert.equal(w.players[0].health, 65);
    assert.equal(w.players[0].armor, 20);
    assert.equal(w.players[0].looted, 3);
    const { barricades, fortified, spikes, blastWalls } = w.players[0];
    assert.deepEqual([barricades, fortified, spikes, blastWalls], [6, 4, 1, 1]);
    assert.deepEqual(
      w.players.map((p) => p.fortified),
      [4, 2],
    );
    assert.deepEqual(
      w.players.map((p) => p.ammo),
      [60, 60],
    );
    assert.equal(w.crates.length, 0);
    h.step({}, true);
  }
});

test("simultaneous builds from opposite areas on the same tile use one barricade", () => {
  const h = setup();
  const build = (ax, ay) => ({ ...idle(), action: 1, slot: BARRICADE, ax, ay });
  h.step({ 1: build(36, 0), 2: build(-60, -12) }, true);
  h.steps(8);
  const w = h.recovered();
  assert.equal(w.walls.length, 1);
  for (const p of w.players) {
    assert.equal(p.barricades, capacity - (p.id === w.walls[0].who ? 1 : 0));
    assert.equal(p.built, Number(p.id === w.walls[0].who));
  }
});

test("a snare catches a crossing zombie and breaks once on a shot from another area", () => {
  const h = setup((w) => {
    fighter(w.players[0], 36, 30);
    fighter(w.players[1], 44, 30);
    zombie(w, 41, 30, 1, 6);
  });
  const build = { ...idle(), action: 1, slot: SNARE, ax: 6 * S };
  h.step({ 1: build }, true);
  h.steps(12);
  const held = h.recovered();
  const [trap] = held.walls;
  assert.equal(trap.x, 42);
  assert.equal(trap.kind, SNARE);
  assert.ok(trap.hp < equipment[SNARE].hp);
  const copy = new Game([], 0, held);
  assert.equal(copy.snareFor(held.zombies.find((z) => z.x === 42)), trap);
  assert.equal(held.players[0].snares, equipment[SNARE].capacity - 1);
  h.step({ 1: { ...build, action: 2 } }, true);
  h.steps(4);
  assert.ok(h.recovered().walls[0].hp < trap.hp);
  h.step({ 1: { ...idle(), slot: PISTOL, ax: 6 * S, fire: 1 } }, true);
  h.steps(8);
  const after = h.recovered();
  assert.equal(after.walls.length, 0);
  assert.equal(after.zombies.length, 1);
  assert.equal(after.players[0].snares, equipment[SNARE].capacity - 1);
  assert.equal(after.players[0].kills, 1);
  assert.equal(h.sectors[0].structureAt(42 + 30 * COLS), undefined);
});

test("adjoining blocks on either side of an area boundary can both commit", () => {
  const h = setup();
  const first = { ...idle(), action: 1, slot: BARRICADE, ax: 48 };
  const second = { ...first, ax: -60, ay: -12 };
  h.step({ 1: first, 2: second }, true);
  h.steps(6);
  const w = h.recovered();
  assert.deepEqual(
    w.players.map((p) => p.barricades),
    [capacity - 1, capacity - 1],
  );
  assert.equal(w.walls.length, 2);
  for (const s of h.sectors) {
    assert.equal(s.barriers[41 + 30 * COLS]?.who, 2);
    assert.equal(s.barriers[42 + 30 * COLS]?.who, 1);
  }
  h.step({ 1: { ...first, action: 2 } }, true);
  h.steps(6);
  for (const s of h.sectors) {
    assert.equal(s.barriers[41 + 30 * COLS]?.who, 2);
    assert.equal(s.barriers[42 + 30 * COLS], undefined);
  }
  assert.deepEqual(
    h.recovered().players.map((p) => p.barricades),
    [capacity, capacity - 1],
  );
});

test("a zombie pursues a nearer turret across an area border and returns to a player after it breaks", () => {
  const h = setup((w) => {
    w.wave = 9;
    fighter(w.players[0], 36, 30);
    zombie(w, 40, 30, 20, 1);
    w.walls.push({ kind: TURRET, who: 2, x: 42, y: 30, hp: equipment[TURRET].hp, pressure: 0, fuse: 0 });
  });
  const [west, east] = h.sectors;
  const [z] = west.w.zombies;
  h.step();
  assert.deepEqual([z.x, z.y], [41, 30]);
  h.steps(variants[z.kind].stepTicks);
  assert.equal(west.events.filter((e) => e.type === "turretStrike").length, 1);
  assert.equal(east.w.walls.length, 1);
  h.steps(2);
  assert.equal(east.w.walls.length, 0);
  assert.equal(west.structureAt(42 + 30 * COLS), undefined);
  h.steps(variants[z.kind].stepTicks);
  assert.deepEqual([z.x, z.y], [40, 30]);
});

test("a turret beyond the building border attracts zombies until its owner salvages it", () => {
  const h = setup((w) => {
    w.wave = 9;
    fighter(w.players[0], 24, 30);
    fighter(w.players[1], 58, 30).turrets = 1;
    zombie(w, 40, 30, 10, 3);
  });
  const [west] = h.sectors;
  const [z] = west.w.zombies;
  const build = { ...idle(), action: 1, slot: TURRET, ax: -6 * S };
  h.step({ 2: build }, true);
  h.steps(2);
  assert.deepEqual([z.x, z.y], [41, 30]);
  assert.equal(west.w.walls.length, 0);
  h.step({ 2: { ...build, action: 2 } }, true);
  h.steps(variants[z.kind].stepTicks);
  assert.deepEqual([z.x, z.y], [40, 30]);
  assert.equal(h.recovered().walls.length, 0);
});

test("a closer player outside the camera border still wins over a local turret", () => {
  for (const useTiles of [false, true]) {
    const h = setup((w) => {
      w.wave = 9;
      fighter(w.players[0], 24, 30);
      fighter(w.players[1], 53, 30);
      zombie(w, 40, 30, 10, 1);
      w.walls.push({ kind: TURRET, who: 1, x: 26, y: 30, hp: equipment[TURRET].hp, pressure: 0, fuse: 0 });
    });
    const [west] = h.sectors;
    const remote = 53 + 30 * COLS;
    // The full player pose stops ten tiles beyond the area. A newer
    // occupied tile, when present, supersedes the older area hint.
    west.run({}, [], {
      players: [], zombies: [], crates: [],
      focus: [-1, useTiles ? remote + 5 : remote],
      spawnTiles: useTiles ? new Map([[1, [remote]]]) : undefined,
    });
    assert.equal(west.w.zombies[0].x, 41);
  }
});

test("a remote turret spends, credits, repairs and refunds the right players exactly once", () => {
  const h = setup((w) => {
    w.wave = 9;
    for (const p of w.players) w.crates.push({ x: p.x, y: p.y, end: w.tick + 200 });
    zombie(w, 45, 30, 1, 500);
  });
  const build = { ...idle(), action: 1, slot: TURRET, ax: 4 * S };
  h.step({ 1: build }, true);
  h.steps(5);
  assert.equal(h.recovered().walls.length, 0);
  h.step({ 1: { ...idle(), dx: 1 }, 2: { ...idle(), dx: -1 } }, true);
  h.steps(5);
  assert.deepEqual(h.recovered().players.map((p) => p.turrets), [1, 1]);
  h.step({ 1: build }, true);
  h.steps(25);
  const w = h.recovered();
  assert.equal(w.walls.length, 1);
  assert.deepEqual(w.players.map((p) => [p.built, p.turrets, p.kills]), [[1, 0, 1], [0, 1, 0]]);
  const turret = h.sectors[1].w.walls[0];
  assert.equal(turret.kind, TURRET);
  turret.hp = 1;
  h.step({ 2: { ...idle(), action: 1, slot: BARRICADE, ax: -4 * S, ay: -S } }, true);
  h.steps(5);
  assert.equal(turret.hp, equipment[TURRET].hp);
  h.step({ 1: { ...build, action: 2 } }, true);
  h.steps(5);
  const recovered = h.recovered();
  assert.equal(recovered.walls.length, 0);
  assert.deepEqual(recovered.players.map((p) => p.turrets), [1, 0]);
});

test("a build in the next area uses one personal barricade and protects the owner’s refund", () => {
  const h = setup((w) => {
    w.players[0].barricades = 1;
  });
  h.step({ 1: { ...idle(), action: 1, slot: BARRICADE, ax: 48 } }, true);
  for (let i = 0; i < 10; i++) {
    const w = h.recovered();
    assert.equal(w.walls.length, 1);
    assert.deepEqual(
      w.players.map((p) => p.built),
      [1, 0],
    );
    assert.deepEqual(
      w.players.map((p) => p.barricades),
      [0, capacity],
    );
    h.step({}, true);
  }
  assert.equal(h.sectors[1].barriers[42 + 30 * COLS]?.who, 1);
  assert.equal(h.sectors[0].barriers[42 + 30 * COLS]?.who, 1);
  assert.equal(h.sectors[0].barriers[41 + 30 * COLS], undefined);
  h.step({ 2: { ...idle(), action: 2, slot: BARRICADE, ax: -48, ay: -12 } }, true);
  h.steps(5);
  assert.equal(h.recovered().walls.length, 1, "a teammate cannot salvage it");
  h.sectors[1].w.walls[0].hp -= 50;
  h.step({ 2: { ...idle(), action: 1, slot: BARRICADE, ax: -48, ay: -12 } }, true);
  h.steps(3);
  assert.deepEqual(
    h.recovered().players.map((p) => p.barricades),
    [0, capacity - 1],
  );
  h.step({ 1: { ...idle(), action: 2, slot: BARRICADE, ax: 48 } }, true);
  h.steps(5);
  assert.equal(h.recovered().walls.length, 0);
  assert.deepEqual(
    h.recovered().players.map((p) => p.barricades),
    [1, capacity - 1],
  );
  assert.ok(!h.sectors[1].barriers[42 + 30 * COLS]);
});

test("even at the edge of build range, a repair uses one matching wall across areas", () => {
  for (const x of [42, 45]) {
    const h = setup((w) => {
      w.players[0].fortified = 1;
      w.walls.push({ x, y: 30, kind: FORTIFIED, hp: 1, pressure: 0, who: 2, fuse: 0 });
    });
    h.step({ 1: { ...idle(), action: 1, slot: BARRICADE, ax: (x - 38) * S } }, true);
    h.steps(5);
    const w = h.recovered();
    assert.deepEqual(
      w.players.map((p) => [p.barricades, p.fortified]),
      [
        [capacity, 0],
        [capacity, equipment[FORTIFIED].capacity],
      ],
    );
    assert.equal(w.players[0].built, 0);
    assert.equal(w.walls[0].who, 2);
    assert.equal(w.walls[0].hp, equipment[FORTIFIED].hp);
  }
});

test("a missing matching wall blocks a distant repair even with spare barricades", () => {
  const h = setup((w) => {
    w.players[0].fortified = 0;
    w.walls.push({ x: 45, y: 30, kind: FORTIFIED, hp: 21, pressure: 0, who: 2, fuse: 0 });
  });
  h.step({ 1: { ...idle(), action: 1, slot: BARRICADE, ax: 84 } }, true);
  h.steps(5);
  const w = h.recovered();
  assert.equal(w.walls[0].hp, 21);
  assert.deepEqual([w.players[0].barricades, w.players[0].fortified], [capacity, 0]);
});

test("a failed distant placement returns the reserved type exactly once", () => {
  const h = setup((w) => {
    w.players[0].spikes = 0;
    w.players[0].fortified = 1;
    zombie(w, 45, 30);
  });
  h.step({ 1: { ...idle(), action: 1, slot: FORTIFIED, ax: 7 * S } }, true);
  assert.equal(h.sectors[0].w.players[0].fortified, 0);
  for (let i = 0; i < 6; i++) {
    const w = h.recovered();
    const [p] = w.players;
    assert.equal(w.walls.length, 0);
    assert.deepEqual([p.barricades, p.fortified, p.spikes, p.built], [capacity, 1, 0, 0]);
    h.step({}, true);
  }
});

test("cross-border salvage returns the actual type only for an intact wall with room in stock", () => {
  const max = equipment[FORTIFIED].capacity;
  for (const [damage, before, after] of [
    [0, 0, 1],
    [1, 0, 0],
    [0, max, max],
  ]) {
    const h = setup((w) => {
      w.players[0].fortified = before;
      w.players[0].barricades = 2;
      const hp = equipment[FORTIFIED].hp - damage;
      w.walls.push({ x: 45, y: 30, kind: FORTIFIED, hp, pressure: 0, who: 1, fuse: 0 });
    });
    h.step({ 1: { ...idle(), action: 2, slot: BARRICADE, ax: 7 * S } }, true);
    h.step({}, true);
    const removals = h.sectors[1].events.filter((e) => e.type === "remove");
    assert.equal(removals.length, 1);
    assert.equal(removals[0].msg, undefined, "the wall's area cannot promise an inventory return");
    h.steps(5);
    const w = h.recovered();
    assert.equal(w.walls.length, 0);
    assert.deepEqual([w.players[0].barricades, w.players[0].fortified], [2, after]);
  }
});

test("an isolated long shot resolves in distance order across three authorities", () => {
  const h = setup((w) => {
    fighter(w.players[0], 26, 30);
    zombie(w, 29, 30);
    zombie(w, 56, 30);
    zombie(w, 57, 30);
    w.kills = KILLS_PER_BARRICADE - 2;
    w.players[0].kills = KILLS_PER_BARRICADE - 2;
    w.players[0].barricades = 0;
  }, 3);
  h.step({ 1: { ...idle(), slot: UZI, ax: 380, fire: 1 } }, true);
  for (let i = 0; i < 12; i++) {
    const w = h.recovered();
    assert.equal(w.kills, KILLS_PER_BARRICADE);
    assert.equal(w.players[0].kills, KILLS_PER_BARRICADE);
    assert.deepEqual(
      w.players.map((p) => p.barricades),
      [1, capacity],
    );
    assert.deepEqual(
      w.zombies.map((z) => z.x),
      [75, 57],
    );
    h.step({}, true);
  }
});

test("one sniper shot shares its eight hits across three areas, including during recovery", () => {
  const h = setup((w) => {
    w.wave = 8;
    fighter(w.players[0], 24, 30);
    for (const x of [60, 58, 57, 56, 52, 48, 36, 30, 27, 26]) zombie(w, x, 30, 5);
  }, 3);
  h.step({ 1: { ...idle(), slot: SNIPER, ax: 480, fire: 1 } }, true);
  for (let i = 0; i < 10; i++) {
    const w = h.recovered();
    assert.equal(w.kills, 8);
    assert.equal(w.players[0].kills, 8);
    assert.equal(w.players[0].rounds, equipment[SNIPER].capacity - 1);
    assert.deepEqual(w.zombies.map((z) => z.x), [75, 60, 58]);
    h.step({}, true);
  }
});

test("a flamethrower volley hits both areas once and credits its shooter after recovery", () => {
  const h = setup((w) => {
    w.wave = 7;
    w.friendlyFire = true;
    fighter(w.players[0], 39, 30);
    fighter(w.players[1], 43, 30);
    zombie(w, 41, 30);
    zombie(w, 43, 30);
    zombie(w, 44, 30, 2);
  });
  h.step({ 1: { ...idle(), slot: FLAMETHROWER, ax: 120, fire: 1 } }, true);
  for (let i = 0; i < 6; i++) {
    const w = h.recovered();
    assert.equal(w.kills, 2);
    assert.equal(w.players[0].kills, 2);
    assert.equal(w.players[0].fuel, equipment[FLAMETHROWER].capacity - 1);
    assert.equal(w.players[1].health, 90);
    assert.equal(w.zombies.find((z) => z.x === 44).hp, 1);
    h.step({}, true);
  }
});

test("a cross-border explosion, chain reaction and kill awards survive a replay", () => {
  const h = setup((w) => {
    zombie(w, 40, 30, 3);
    zombie(w, 43, 30, 3);
    zombie(w, 50, 30, 3);
    w.walls.push({ kind: BLAST_WALL, x: 46, y: 30, hp: 1, pressure: 0, who: 1, fuse: 0 });
  });
  h.step({ 1: { ...idle(), action: 3, slot: GRENADE, ax: 36 } }, true);
  h.steps(34);
  const w = h.recovered();
  assert.equal(w.kills, 3);
  assert.equal(w.players[0].kills, 3);
  assert.equal(w.players[0].grenades, 5);
  assert.equal(w.walls.length, 0);
  assert.deepEqual(
    w.players.map((p) => p.health),
    [100, 100],
  );
});

test("friendly fire applies across area boundaries once, including a player's own blast", () => {
  for (const on of [false, true]) {
    const h = setup((w) => {
      w.friendlyFire = on;
      fighter(w.players[0], 40, 30);
      fighter(w.players[1], 43, 30);
      zombie(w, 47, 30, 1);
    });
    h.step({ 1: { ...idle(), slot: UZI, ax: 200, fire: 1 } }, true);
    h.steps(3);
    const w = h.recovered();
    assert.equal(w.friendlyFire, on);
    assert.equal(w.players[1].health, on ? 100 - equipment[UZI].damage * 10 : 100);
    assert.equal(w.kills, 1);
    h.steps(10);
    const a = h.sectors[0].w.players[0];
    h.sectors[0].w.grenades.push({
      kind: GRENADE,
      who: a.id,
      x: a.x,
      y: a.y,
      tx: coord(41),
      ty: a.y,
      end: h.sectors[0].w.tick + 1,
    });
    h.steps(4);
    const after = h.recovered();
    for (const p of after.players)
      assert.equal(
        p.health,
        w.players.find((q) => q.id === p.id).health - (on ? equipment[GRENADE].damage * 10 : 0),
      );
  }
});

test("an explosion at the area boundary damages only owned defenses once, even on recovery", () => {
  for (const on of [false, true]) {
    const h = setup((w) => {
      w.friendlyFire = on;
      const game = new Game([], 0, w);
      game.place(41, 29, FORTIFIED, 2);
      game.place(42, 29, FORTIFIED, 1);
      game.place(42, 30, BARRICADE, 1);
      w.grenades.push({ kind: GRENADE, who: 1, x: coord(38), y: coord(30), tx: coord(41), ty: coord(30), end: w.tick + 1 });
    });
    h.step({}, true);
    for (let i = 0; i < 5; i++) {
      const after = h.recovered();
      assert.deepEqual(
        after.walls.map((b) => b.hp).sort((a, b) => a - b),
        on ? [180, 820, 820] : [360, 1000, 1000],
      );
      h.step({}, true);
    }
    const a = h.sectors[0].w.players[0];
    h.sectors[0].w.grenades.push({
      kind: GRENADE,
      who: 1,
      x: a.x,
      y: a.y,
      tx: coord(41),
      ty: coord(30),
      end: h.sectors[0].w.tick + 1,
    });
    h.steps(5);
    const after = h.recovered();
    assert.deepEqual(
      after.walls.map((b) => b.hp).sort((a, b) => a - b),
      on ? [640, 640] : [360, 1000, 1000],
    );
    assert.ok(h.sectors.every((s) => !!s.barriers[42 + 30 * COLS] === !on));
  }
});

test("all areas use the friendly fire setting at detonation, even if it changes before delivery", () => {
  for (const on of [false, true]) {
    const h = setup((w) => {
      w.friendlyFire = !on;
      fighter(w.players[0], 39, 30);
      fighter(w.players[1], 43, 30);
      const game = new Game([], 0, w);
      game.place(41, 29, FORTIFIED, 2);
      game.place(42, 29, FORTIFIED, 1);
      w.grenades.push({ kind: GRENADE, who: 1, x: coord(39), y: coord(30), tx: coord(41), ty: coord(30), end: w.tick + 2 });
    });
    h.step({});
    for (const s of h.sectors) s.w.friendlyFire = on;
    h.step({}, true);
    for (const s of h.sectors) s.w.friendlyFire = !on;
    for (let i = 0; i < 4; i++) {
      const after = h.recovered();
      assert.deepEqual(
        after.players.map((p) => p.health),
        on ? [70, 70] : [100, 100],
      );
      assert.deepEqual(
        after.walls.map((b) => b.hp),
        on ? [820, 820] : [1000, 1000],
      );
      h.step({}, true);
    }
  }
});

test("rocket ownership changes during flight and the impact applies once", () => {
  const h = setup((w) => {
    zombie(w, 54, 30, 3);
  });
  h.step({ 1: { ...idle(), fire: 1, slot: BAZOOKA, ax: 240 } }, true);
  h.steps(20);
  const w = h.recovered();
  assert.equal(w.kills, 1);
  assert.equal(w.players[0].kills, 1);
  assert.equal(w.players[0].rockets, equipment[BAZOOKA].capacity - 1);
  assert.equal(w.rockets.length, 0);
});
test("crossing zombies reserve their origin and reject occupied destinations", () => {
  const h = setup((w) => {
    fighter(w.players[0], 46, 30);
    fighter(w.players[1], 47, 31);
    zombie(w, 41, 30, 1, 1);
    zombie(w, 40, 30, 1, 1);
  });
  h.step();
  const out = h.parts[0].m.out.find((e) => e.op.k === "zombie");
  assert.ok(out);
  const { x, y } = out.op.z;
  const blocker = zombie(h.parts[1].w, x, y);
  blocker.id = 98;
  h.parts[0].m.ledger.goal++;
  h.steps(4);
  const w = h.recovered();
  assert.equal(w.zombies.length, 4);
  assert.equal(new Set(w.zombies.map((z) => z.x + z.y * COLS)).size, 4);
  assert.equal(w.zombies.find((z) => z.id === out.op.z.id).x, 41);
});
test("every area starts the next wave as soon as the last kill settles", () => {
  const h = setup((w) => {
    w.zombies = [];
    zombie(w, 39, 30);
    for (const p of w.players) p.health = 42;
  });
  h.step({ 1: { ...idle(), fire: 1, ax: 80 } });
  for (let i = 0; i < 30 && h.sectors.some((s) => s.w.wave === 6); i++) {
    h.step();
    for (const s of h.sectors) assert.equal(s.w.intermission, 0);
  }
  for (const s of h.sectors) {
    assert.equal(s.w.wave, 7);
    assert.ok(s.w.spawning + s.w.zombies.length > 0);
    assert.equal(s.w.players[0].health, 64);
  }
  assert.equal(h.recovered().kills, 1);
});

test("all regions must finish before the wave clears. New spawn tickets are unique and react to joins", () => {
  const h = setup((w) => {
    w.zombies = [];
    zombie(w, 39, 30);
    zombie(w, 47, 31);
  });
  h.step({ 1: { ...idle(), fire: 1, ax: 80 } });
  h.steps(18);
  assert.equal(h.parts[0].w.wave, 6);
  h.step({ 2: { ...idle(), fire: 1, ax: 80 } });
  h.steps(18);
  for (const s of h.sectors) {
    assert.equal(s.w.wave, 7);
    assert.equal(s.w.intermission, 0);
  }
  const before = h.recovered();
  assert.equal(before.wave, 7);
  assert.equal(before.zombies.length + before.spawning, waveBudget(7, 2));
  h.d.seats.set(3, 1);
  for (const s of h.sectors) assert.equal(s.join(3, 1), true);
  h.steps(8);
  const after = h.recovered();
  assert.equal(after.zombies.length + after.spawning, waveBudget(7, 3));
  assert.equal(after.peak, 3);
  h.d.seats.delete(3);
  for (const s of h.sectors) s.drop(3);
  h.steps(6);
  assert.equal(h.recovered().peak, 3);
});

test("two simultaneous first kills create one team crate even after replay and recovery", () => {
  const h = setup((w) => {
    zombie(w, 39, 30);
    zombie(w, 47, 31);
  });
  const shot = { ...idle(), fire: 1, ax: 80 };
  h.step({ 1: shot, 2: shot }, true);
  for (let i = 0; i < 10; i++) {
    const w = h.recovered();
    assert.equal(w.kills, 2);
    assert.equal(w.crates.length, 1);
    h.step({}, true);
  }
  assert.equal(h.sectors[0].m.ledger.supplies.length, 1);
  h.steps(360);
  assert.equal(h.recovered().crates.length, 0);
  assert.deepEqual(h.sectors[0].m.ledger.supplies, []);
});
test("the team shares crate spacing, capacity and releases across a border", () => {
  const h = setup((w) => {
    w.kills = 12;
    w.crates = [15, 29, 41].map((x) => ({ x: coord(x), y: coord(30), end: w.tick + 360 }));
  });
  function offer(x, lucky = true) {
    h.sectors[1].mail.post(0, { k: "offer", cell: x + 30 * COLS, lucky });
    h.steps(4);
  }
  offer(42);
  offer(53, false);
  assert.equal(h.recovered().crates.length, 3);
  offer(53);
  assert.equal(h.recovered().crates.length, 4);
  h.steps(180);
  offer(60);
  assert.equal(h.recovered().crates.length, 4);
  h.sectors[1].removeCrate(0);
  offer(60);
  assert.equal(h.recovered().crates.length, 4);
  assert.equal(h.recovered().crates.at(-1).x, coord(60));
});

test("a full entry area passes one new player to the next owner, even on a duplicate delivery", () => {
  const h = setup();
  h.d.seats.set(3, 0);
  for (const s of h.sectors) s.join(3, 0, true);
  // A temporary reservation prevents placement in the first region.
  const owner = h.sectors[0];
  for (let i = 0; i < COLS * ROWS; i++) if (h.d.tiles[i] === 0) owner.m.holds[i] = 9;
  owner.enter(3);
  owner.m.holds = {};
  h.steps(6);
  assert.equal(owner.local(3), undefined);
  assert.ok(h.sectors[1].local(3));
  assert.equal(h.recovered().players.length, 3);
  assert.equal(h.recovered().peak, 3);
});
test("stale counts cannot declare defeat during a crossing or when a living player is present", () => {
  const h = setup();
  const host = h.sectors[0],
    ledger = host.m.ledger;
  for (const c of ledger.counts) c.down = c.users;
  host.waves.tick();
  assert.ok(ledger.waiting.length);
  h.steps(10);
  assert.equal(h.recovered().over, false);
  for (const s of h.sectors) for (const p of s.w.players) p.health = 0;
  h.steps(20);
  assert.ok(h.sectors.every((s) => s.w.over));
});
test("a region with no map edge can own the approach without losing tickets or splitting a giant", () => {
  const regions = [
    { left: 44, top: 20, right: 124, bottom: 100 },
    { left: 0, top: 0, right: COLS, bottom: 20 },
    { left: 0, top: 100, right: COLS, bottom: ROWS },
    { left: 0, top: 20, right: 44, bottom: 100 },
    { left: 124, top: 20, right: COLS, bottom: 100 },
  ];
  const workers = regions.map((_, i) => i + 1);
  const d = new Directory({
    regions,
    workers,
    seats: workers.map((id, i) => [id, i]),
  });
  const { w } = new Game(workers, 123);
  Object.assign(w, { wave: 10, spawning: waveBudget(10, workers.length) });
  const parts = splitWorld(w, d);
  assert.equal(parts[0].w.players.length, workers.length);
  const sectors = parts.map((p, i) => new Sector(i, d, p));
  for (const s of sectors) s.run({});
  assert.equal(parts[0].w.zombies[0].kind, COLOSSUS);
  assert.equal(parts[0].m.clearance, 11);
  const space = parts.map((p) => rowCount(p.w, p.m).space);
  for (const s of sectors.slice(1)) {
    s.w.countdown = 0;
    s.run({}, [], { players: [], zombies: [], crates: [], focus: [], space });
    assert.equal(s.w.zombies.length, 0);
    assert.ok(s.m.out.some((e) => e.to === 0 && e.op.k === "rehome" && e.op.count > 0));
  }
  for (const z of parts[0].w.zombies) {
    for (const off of z.kind === COLOSSUS ? wideCells : [0]) {
      const x = (z.from + off) % COLS,
        y = Math.floor((z.from + off) / COLS);
      assert.equal(d.at(x, y), 0);
      const near = Math.min(
        ...w.players.map((p) => Math.max(Math.abs(x - grid(p.x)), Math.abs(y - grid(p.y)))),
      );
      assert.ok(near >= 26 && near <= 33);
    }
  }
  const recovered = settleCopies(d, structuredClone(parts));
  assert.equal(
    recovered.reduce((n, p) => n + p.m.cap + p.w.zombies.length, 0),
    ACTIVE_LIMIT,
  );
  assert.equal(
    recovered.reduce((n, p) => n + p.w.spawning + p.w.zombies.length, 0),
    w.spawning,
  );
});

test("players covering both halves push new spawns to the real map edges, never an area border", () => {
  const regions = [
    { left: 0, top: 0, right: 84, bottom: ROWS },
    { left: 84, top: 0, right: COLS, bottom: ROWS },
  ];
  const ids = [1, 2, 3, 4, 5, 6];
  const d = new Directory({
    regions,
    workers: [1, 2],
    seats: ids.map((id, i) => [id, i % 2]),
  });
  const { w } = new Game(ids, 42);
  for (const [k, p] of w.players.entries()) fighter(p, 28 + (k % 3) * 56, k < 3 ? 30 : 90);
  Object.assign(w, { wave: 1, spawning: waveBudget(1, ids.length) });
  const parts = splitWorld(w, d);
  const sectors = parts.map((p, i) => new Sector(i, d, p));
  for (const s of sectors) {
    const fringe = {
      players: parts[1 - s.area].w.players,
      zombies: [],
      crates: [],
      focus: [],
    };
    s.run({}, [], fringe);
    s.w.countdown = 0;
    s.run({}, [], {
      ...fringe,
      space: parts.map((p) => rowCount(p.w, p.m).space),
    });
    assert.ok(s.w.zombies.length);
    for (const z of s.w.zombies) {
      const x = z.from % COLS,
        y = Math.floor(z.from / COLS);
      assert.equal(d.at(x, y), s.area);
      assert.ok(x === 1 || x === COLS - 2 || y === 1 || y === ROWS - 2);
    }
  }
});

test("reserved approaches hold spawn tickets until free, without losing or duplicating active slots", () => {
  const h = setup((w) => {
    w.zombies = [];
    w.spawning = 6;
    w.spawned = 0;
    w.countdown = 0;
  });
  const a = h.sectors[0],
    b = h.sectors[1];
  // Leave only the tiles near the two players free. The approach and edges are reserved.
  for (const s of [a, b])
    for (let i = 0; i < COLS * ROWS; i++) {
      const dx = Math.abs((i % COLS) - 42),
        dy = Math.abs(Math.floor(i / COLS) - 30);
      if (dx > 2 || dy > 2) s.m.holds[i] = 3;
    }
  h.steps(48);
  assert.equal(h.recovered().spawning, 6);
  assert.ok(h.parts.every((p) => !p.w.zombies.length));
  for (const s of [a, b]) s.m.holds = {};
  for (let t = 0; t < 45; t++) {
    h.step({}, true);
    const copy = settleCopies(h.d, structuredClone(h.parts));
    assert.equal(
      copy.reduce((n, s) => n + s.m.cap + s.w.zombies.length, 0),
      ACTIVE_LIMIT,
    );
  }
  assert.equal(h.recovered().spawning, 0);
});

test("early spawn transfers wait for the local budget, including after a failure", () => {
  const h = setup((w) => {
    w.zombies = [];
    w.intermission = 1;
  }, 3);
  const [book, source, target] = h.sectors;
  book.run({});
  const budgets = book.mail.batch().out.filter((e) => e.op.k === "budget");
  const own = budgets.find((e) => e.to === 1);
  const other = budgets.find((e) => e.to === 2);
  source.receive([own]);
  const [next, ordinal, count] = source.m.ids.shift();
  const slots = Math.min(source.m.cap, count);
  source.m.cap -= slots;
  source.w.spawning -= count;
  source.mail.post(2, { k: "rehome", next, ordinal, count, slots, hops: 1, wave: 7 });
  const send = source.mail.batch().out;
  assert.ok(send.length);
  target.receive(send);
  assert.equal(target.mail.delayed, 1);
  assert.equal(target.w.spawning, 0);
  assert.equal(target.mail.batch().ack.length, 0);
  const before = h.recovered();
  assert.equal(before.wave, 7);
  assert.equal(before.spawning, waveBudget(7, 2));
  target.receive([...send, other]);
  assert.equal(target.mail.delayed, 0);
  assert.equal(target.w.spawning, other.op.count + count);
  assert.equal(target.m.seen[1], 1);
  assert.deepEqual(h.recovered(), before);
});

test("players moving across a wave change receive one refill in either order", () => {
  for (const first of ["source", "target"]) {
    const h = setup((w) => {
      w.zombies = [];
      const p = fighter(w.players[0], 55, 30);
      p.x += 5;
      p.health = 12;
      p.barricades = p.fortified = p.ammo = 0;
    }, 3);
    const [book, source, target] = h.sectors;
    for (const s of h.sectors) s.m.announced = s.m.drain = 1;
    book.waves.grant(waveBudget(7, 2), 7, 2, true);
    book.settle();
    const [a, b] = book.mail.batch().out;
    if (first === "source") source.receive([a]);
    else target.receive([b]);
    source.run({ 1: { ...idle(), dx: 1, sample: 10 } });
    const crossing = source.mail.batch().out.filter((e) => e.op.k === "arrive");
    assert.equal(crossing.length, 1);
    target.receive(crossing);
    assert.equal(target.mail.delayed, first === "source" ? 1 : 0);
    for (const result of [h.recovered(), h.recovered()]) {
      assert.equal(result.players[0].health, 34);
      assert.equal(result.players[0].ammo, 32);
      assert.equal(result.players[0].barricades, equipment[BARRICADE].refill);
      assert.equal(result.players[0].fortified, equipment[FORTIFIED].refill);
    }
    source.receive([a]);
    target.receive([b, ...crossing]);
    assert.equal(target.w.players.find((p) => p.id === 1).health, 34);
    assert.equal(target.w.players.find((p) => p.id === 1).ammo, 32);
    assert.equal(target.w.players.find((p) => p.id === 1).barricades, equipment[BARRICADE].refill);
  }
});

test("a second hit while a crossing is pending releases the original cell", () => {
  const h = setup((w) => {
    zombie(w, 41, 30, 3);
  });
  const s = h.sectors[0],
    z = s.w.zombies.find((z) => z.x === 41);
  z.kind = 0;
  const cell = 41 + 30 * COLS;
  s.impact(z, s.w.players[0], 0, 1, 0);
  assert.equal(z.x, 42);
  assert.equal(s.m.holds[cell], z.id);
  s.impact(z, s.w.players[0], 0, 1, 0);
  assert.equal(z.x, 42);
  s.impact(z, s.w.players[0], 0, 1, 0);
  assert.equal(z.hp, 0);
  assert.equal(s.m.holds[cell], undefined);
  assert.equal(s.crowd[cell], 0);
  s.w.zombies = s.w.zombies.filter((z) => z.hp > 0);
  s.settle();
  const result = h.recovered();
  assert.equal(result.kills, 1);
  assert.equal(result.crates[0].x, coord(41));
  assert.equal(result.zombies.length, 1);
});

test("a builder cannot use a teammate’s barricades in either area", () => {
  const h = setup((w) => {
    w.players[0].barricades = 0;
  });
  for (const ax of [36, 48]) {
    h.step({ 1: { ...idle(), action: 1, slot: BARRICADE, ax } }, true);
    h.steps(4);
    const w = h.recovered();
    assert.equal(w.walls.length, 0);
    assert.deepEqual(
      w.players.map((p) => p.barricades),
      [0, capacity],
    );
  }
});

test("a delayed crossing receipt cannot make an observed zombie writable again", () => {
  const h = setup((w) => {
    fighter(w.players[0], 41, 30);
    const z = zombie(w, 42, 30);
    z.from = 41 + 30 * COLS;
  });
  const [a, b] = h.sectors;
  const z = b.w.zombies.find((z) => z.x === 42);
  a.m.holds[z.from] = z.id;
  const seen = structuredClone(z);
  const cap = a.m.cap;
  a.receive([], { players: [], zombies: [seen], crates: [], focus: [] });
  // A diagonal shot grazes the other area before its center line crosses.
  a.shoot(a.w.players[0], 0, 0.68, Math.sqrt(1 - 0.68 ** 2));
  assert.equal(seen.hp, z.hp);
  assert.equal(a.m.cap, cap);
  assert.equal(a.w.kills, 0);
  assert.equal(a.m.holds[z.from], z.id);
  const hits = a.m.out.filter((e) => e.op.k === "impact");
  assert.equal(hits.length, 1);
  b.receive([...hits, ...hits]);
  assert.equal(b.w.kills, 1);
  assert.equal(a.w.kills, 0);
});

test("a budget between two transfers from one sender cannot reorder them", () => {
  const h = setup((w) => {
    w.zombies = [];
    w.intermission = 1;
  }, 3);
  const [book, source, target] = h.sectors;
  book.run({});
  const budgets = book.mail.batch().out.filter((e) => e.op.k === "budget");
  source.receive([budgets.find((e) => e.to === 1)]);
  for (let i = 0; i < 2; i++) {
    source.m.cap--;
    source.mail.post(2, { k: "rehome", next: 0, ordinal: 0, count: 0, slots: 1, hops: 0, wave: 7 });
  }
  const [a, b] = source.mail.batch().out;
  const before = target.m.cap;
  target.receive([a, budgets.find((e) => e.to === 2), b]);
  assert.equal(target.m.seen[1], 2);
  assert.equal(target.m.cap, before + 2);
  assert.equal(target.mail.delayed, 0);
});

test("two players leaving one tile keep it reserved until both arrivals are settled", () => {
  const h = setup((w) => {
    for (const p of w.players) fighter(p, 41, 30).x += 5;
  });
  const [a, b] = h.sectors;
  const tile = 41 + COLS * 30;
  a.run({ 1: { ...idle(), dx: 1 }, 2: { ...idle(), dx: 1 } });
  const arrivals = a.mail.batch().out.filter((e) => e.op.k === "arrive");
  assert.equal(arrivals.length, 2);
  assert.equal(a.m.holds[tile], -2);
  b.receive(arrivals);
  const receipts = b.mail.batch().out.filter((e) => e.op.k === "free");
  assert.equal(receipts.length, 2);
  // Duplicated receipts cannot open the cell early.
  a.receive([receipts[0], receipts[0]]);
  assert.ok(a.m.holds[tile] < 0);
  a.receive([receipts[1]]);
  assert.equal(a.m.holds[tile], undefined);
});

test("an abandoned rejected crossing releases its origin when the player leaves", () => {
  const h = setup((w) => {
    fighter(w.players[0], 41, 30).x += 5;
    zombie(w, 42, 30);
  });
  const [a, b] = h.sectors;
  a.run({ 1: { ...idle(), dx: 1 } });
  b.receive(a.mail.batch().out);
  const mail = b.mail.batch().out;
  assert.ok(mail.some((e) => e.op.k === "arrive" && e.op.back === undefined));
  h.d.seats.delete(1);
  a.drop(1);
  b.drop(1);
  a.receive(mail);
  assert.deepEqual(a.m.holds, {});
  assert.equal(a.w.players.length, 0);
});

test("a Colossus crosses as one actor with four return cells, even during failure", () => {
  for (const obstructed of [true, false]) {
    let id;
    const h = setup((w) => {
      w.wave = 10;
      fighter(w.players[0], 28, 30);
      fighter(w.players[1], 48, 30);
      const z = zombie(w, 40, 30, variants[COLOSSUS].hp, 1);
      z.kind = COLOSSUS;
      id = z.id;
    });
    h.step();
    const [a, b] = h.sectors;
    const ticket = a.m.out.find((e) => e.op.k === "zombie");
    assert.equal(ticket.op.z.x, 42);
    for (const offset of wideCells) assert.equal(a.m.holds[40 + 30 * COLS + offset], id);
    assert.equal(h.recovered().zombies.filter((z) => z.id === id).length, 1);
    // The last destination cell becomes occupied while the transfer is in flight.
    if (obstructed) fighter(b.w.players[0], 43, 31);
    for (let n = 0; n < 4; n++) {
      h.step({}, true);
      const copy = h.recovered().zombies.filter((z) => z.id === id);
      assert.equal(copy.length, 1);
      assert.equal(copy[0].x, obstructed ? 40 : 42);
    }
    assert.equal(Object.keys(a.m.holds).length, 0);
    const owner = obstructed ? a : b;
    assert.equal(owner.crowd.filter((value) => value === id).length, 4);
    assert.equal(a.w.zombies.concat(b.w.zombies).filter((z) => z.id === id).length, 1);
  }
});

test("a charging giant remembers the first reinforced layer through a crossing and a host loss", () => {
  for (const outer of [41, 42]) {
    const h = setup((w) => {
      w.wave = 10;
      fighter(w.players[0], 24, 16);
      fighter(w.players[1], 46, 30);
      zombie(w, 32, 30, variants[COLOSSUS].hp, 1).kind = COLOSSUS;
      const game = new Game([], 0, w);
      for (const x of [outer, 44]) for (const y of [30, 31]) game.place(x, y, FORTIFIED, 2);
    });
    let transfer,
      hits = 0;
    for (let i = 0; i < 100; i++) {
      h.step({}, true);
      for (const area of h.sectors) hits += area.events.filter((e) => e.type === "crash").length;
      const sent = h.sectors[0].m.out.find((e) => e.op.k === "zombie" && e.op.z.kind === COLOSSUS);
      if (!sent || transfer) continue;
      assert.deepEqual(sent.op.z.charge, { phase: "rush", target: 46 + 30 * COLS, pierced: true });
      // Recover while the strikes and the giant itself are still in flight.
      transfer = h.recovered();
      assert.equal(transfer.zombies.filter((z) => z.kind === COLOSSUS).length, 1);
      assert.equal(transfer.walls.length, 2);
      assert.equal(transfer.walls[0].x, 44);
    }
    assert.ok(transfer);
    const resumed = new Game([], 0, transfer);
    for (let i = 0; i < 10; i++) resumed.step({});
    assert.equal(hits, 1);
    for (const w of [resumed.w, h.recovered()]) {
      assert.deepEqual(
        w.walls.map((b) => b.hp),
        [350, 350],
      );
      assert.equal(w.players.find((p) => p.id === 2).health, 100);
      const giant = w.zombies.find((z) => z.kind === COLOSSUS);
      assert.equal(giant.x, 42);
      assert.equal(giant.charge.phase, "dazed");
    }
    assert.equal(Object.keys(h.sectors[0].m.holds).length, 0);
  }
});

test("a diagonal charge hits on both sides of a boundary and keeps its direction after recovery", () => {
  const h = setup((w) => {
    w.wave = 10;
    fighter(w.players[0], 38, 28);
    fighter(w.players[1], 42, 33);
    const z = zombie(w, 36, 26, variants[COLOSSUS].hp, 1);
    z.kind = COLOSSUS;
    z.charge = { phase: "rush", target: 44 + 34 * COLS };
  });
  let resumed;
  for (let t = 0; t < 25; t++) {
    h.step({}, true);
    if (!resumed && h.sectors[0].m.out.some((e) => e.op.k === "zombie" && e.op.z.kind === COLOSSUS))
      resumed = new Game([], 0, h.recovered());
  }
  assert.ok(resumed);
  for (let i = 0; i < 16; i++) resumed.step({});
  for (const w of [h.recovered(), resumed.w]) {
    const z = w.zombies.find((z) => z.kind === COLOSSUS);
    assert.deepEqual([z.x, z.y, z.charge.phase], [44, 34, "cooldown"]);
    for (const p of w.players) {
      const before = h.initial.players.find((q) => q.id === p.id);
      assert.equal(p.health, 30);
      assert.equal(p.knockback.by, z.id);
      assert.equal(p.x + p.y, before.x + before.y);
      assert.ok(Math.abs(p.x - before.x) >= 25);
    }
  }
  assert.ok(h.sectors.every((s) => Object.keys(s.m.holds).length === 0));
});

test("the charge crosses a player on the area boundary and keeps going after recovery", () => {
  const h = setup((w) => {
    w.wave = 10;
    fighter(w.players[0], 38, 30);
    fighter(w.players[1], 42, 31);
    const z = zombie(w, 36, 30, variants[COLOSSUS].hp, 1);
    z.kind = COLOSSUS;
    z.charge = { phase: "rush", target: 48 + 30 * COLS };
  });
  let resumed;
  const hits = [];
  for (let t = 0; t < 25; t++) {
    h.step({}, true);
    for (const s of h.sectors) hits.push(...s.events.filter((e) => e.type === "ouch"));
    if (!resumed && h.sectors[0].m.out.some((e) => e.op.k === "zombie" && e.op.z.kind === COLOSSUS))
      resumed = new Game([], 0, h.recovered());
  }
  assert.ok(resumed);
  for (let i = 0; i < 16; i++) resumed.step({});
  assert.equal(hits.length, 2);
  for (const w of [h.recovered(), resumed.w]) {
    const z = w.zombies.find((z) => z.kind === COLOSSUS);
    assert.equal(z.x, 48);
    assert.equal(z.charge.phase, "cooldown");
    assert.deepEqual(
      w.players.map((p) => p.health),
      [30, 30],
    );
    assert.deepEqual(
      w.players.map((p) => p.y),
      [coord(27), coord(34)],
    );
    assert.ok(w.players.every((p) => p.knockback?.by === z.id));
  }
  assert.ok(h.sectors.every((s) => Object.keys(s.m.holds).length === 0));
});

test("a thrown player can change areas mid-flight without a second hit or a lost step", () => {
  const h = setup((w) => {
    w.wave = 10;
    fighter(w.players[0], 41, 30);
    fighter(w.players[1], 68, 12);
    const z = zombie(w, 40, 24, variants[COLOSSUS].hp, 1);
    z.kind = COLOSSUS;
    z.charge = { phase: "rush", target: 40 + 36 * COLS };
  });
  let hits = 0,
    resumed;
  for (let t = 0; t < 26; t++) {
    h.step({}, true);
    for (const s of h.sectors) hits += s.events.filter((e) => e.type === "ouch").length;
    const crossing = h.sectors[0].m.out.find((e) => e.op.k === "arrive");
    if (crossing && !resumed) {
      assert.equal(crossing.op.p.knockback.age, 1);
      resumed = new Game([], 0, h.recovered());
    }
  }
  assert.ok(resumed);
  for (let t = 0; t < 14; t++) resumed.step({});
  assert.equal(hits, 1);
  for (const w of [h.recovered(), resumed.w]) {
    const p = w.players.find((p) => p.id === 1);
    assert.deepEqual([p.x, p.y, p.health], [coord(44), coord(30), 30]);
    assert.equal(w.zombies.find((z) => z.kind === COLOSSUS).y, 36);
  }
  assert.ok(h.sectors[1].w.players.some((p) => p.id === 1));
  assert.ok(h.sectors.every((s) => Object.keys(s.m.holds).length === 0));
});

test("one Colossus impact across the boundary hurts both sides once, even with repeated mail", () => {
  const h = setup((w) => {
    w.wave = 10;
    fighter(w.players[0], 41, 32);
    fighter(w.players[1], 43, 31);
    const z = zombie(w, 40, 30, variants[COLOSSUS].hp, 1);
    z.kind = COLOSSUS;
    z.charge = { phase: "rush", target: 42 + 30 * COLS };
    const game = new Game([], 0, w);
    game.place(41, 29, FORTIFIED, 1);
    game.place(44, 30, FORTIFIED, 2);
  });
  const hits = [];
  for (let i = 0; i < 5; i++) {
    h.step({}, true);
    for (const s of h.sectors) hits.push(...s.events.filter((e) => e.type === "crash"));
    const w = h.recovered();
    // Splash damage to nearby walls cannot turn a player hit into a wall stop.
    assert.equal(w.zombies.find((z) => z.kind === COLOSSUS).charge.phase, "cooldown");
    assert.deepEqual(
      w.players.map((p) => p.health),
      [30, 30],
    );
    assert.deepEqual(
      w.walls.map((b) => b.hp),
      [350, 350],
    );
  }
  assert.equal(hits.length, 1);
  assert.deepEqual(
    h.sectors.map((s) => s.w.players[0].health),
    [30, 30],
  );
});

test("a Walker across the border sends the origin of the killing bite", () => {
  const h = setup((w) => {
    fighter(w.players[0], 28, 30);
    fighter(w.players[1], 42, 30).health = 1;
    zombie(w, 41, 30, 1, 1);
  });
  h.step({}, true);
  h.step({}, true);
  const event = h.sectors[1].events.find((e) => e.type === "down");
  assert.deepEqual([event.who, event.tx, event.ty], [2, coord(41), coord(30)]);
});

test("a cross-border Lasher reaches over one row while a normal Colossus swing hits the wall", () => {
  for (const [kind, x, damage] of [
    [LASHER, 40, 12],
    [COLOSSUS, 40, 42],
  ])
    for (const layers of kind === LASHER ? [0, 1, 2] : [0, 1]) {
      const h = setup((w) => {
        fighter(w.players[0], 28, 30);
        fighter(w.players[1], 43, 30);
        const z = zombie(w, x, 30, variants[kind].hp, 1);
        z.kind = kind;
        const game = new Game([], 0, w);
        if (layers >= 1) game.place(42, 30);
        if (layers === 2) game.place(41, 30);
      });
      const blocked = layers > (kind === LASHER ? 1 : 0);
      h.step({}, true);
      // Replaying the undelivered hit during recovery must give the same result.
      const expected = 100 - (blocked ? 0 : damage);
      assert.equal(h.recovered().players.find((p) => p.id === 2).health, expected);
      h.step({}, true);
      const event = h.sectors[1].events.find((e) => e.type === "ouch");
      const offset = kind === COLOSSUS ? 6 : 0;
      if (blocked) assert.equal(event, undefined);
      else {
        assert.deepEqual([event.tx, event.ty], [coord(40) + offset, coord(30) + offset]);
        if (kind === LASHER) assert.equal(event.kind, LASHER);
      }
      h.steps(3);
      const w = h.recovered();
      assert.equal(w.players.find((p) => p.id === 2).health, expected);
      if (layers && kind === COLOSSUS) assert.equal(w.walls[0].hp, equipment[BARRICADE].hp - 120);
      if (layers === 1 && kind === LASHER) assert.equal(w.walls[0].hp, equipment[BARRICADE].hp);
    }
});

test("a second layer completed on the player's side stops a lash already in transit", () => {
  const h = setup((w) => {
    fighter(w.players[0], 28, 30);
    fighter(w.players[1], 43, 30);
    zombie(w, 40, 30, 2, 1).kind = LASHER;
    new Game([], 0, w).place(41, 30);
  });
  h.step();
  assert.ok(h.sectors[0].m.out.some((e) => e.op.k === "award" && e.op.gift.kind === LASHER));
  h.sectors[1].place(42, 30, FORTIFIED, 2);
  assert.equal(h.recovered().players.find((p) => p.id === 2).health, 100);
  h.step({}, true);
  assert.equal(
    h.sectors[1].events.some((e) => e.type === "ouch"),
    false,
  );
  assert.equal(h.sectors[1].w.players[0].health, 100);
});

test("Bloater chains keep one kill credit per zombie across a border and a recovery", () => {
  const h = setup((w) => {
    fighter(w.players[0], 39, 30);
    fighter(w.players[1], 46, 30);
    zombie(w, 41, 30, 1).kind = BLOATER;
    zombie(w, 43, 30, 3).kind = BLOATER;
    zombie(w, 45, 30, 1);
  });
  h.step({ 1: { ...idle(), fire: 1, ax: 120 } }, true);
  for (let n = 0; n < 5; n++) {
    const copy = h.recovered();
    assert.equal(copy.kills, 3);
    assert.deepEqual(
      copy.players.map((p) => [p.health, p.kills]),
      [
        [70, 3],
        [70, 0],
      ],
    );
    h.step({}, true);
  }
});

test("one giant in wave ten across split areas, including a late join and duplicate mail", () => {
  const h = setup((w) => {
    w.wave = 9;
    w.zombies = [];
    w.spawned = 0;
    w.intermission = 1;
  });
  h.steps(6);
  h.d.seats.set(3, 1);
  for (const s of h.sectors) assert.equal(s.join(3, 1), true);
  h.steps(25);
  const w = h.recovered();
  assert.equal(w.wave, 10);
  assert.equal(w.zombies.filter((z) => z.kind === COLOSSUS).length, 1);
  assert.equal(w.spawning + w.zombies.length, waveBudget(10, 3));
});

test("a build request cannot cover a neighboring player's edge", () => {
  const h = setup((w) => {
    fighter(w.players[0], 41, 30).x += 5;
    fighter(w.players[1], 46, 30);
  });
  h.step({ 2: { ...idle(), slot: BARRICADE, action: 1, ax: -48 } });
  h.steps(3);
  assert.equal(h.recovered().walls.length, 0);
});

test("a giant pushes four smaller zombies across an area boundary before freeing the return cells", () => {
  const ids = [];
  const h = setup((w) => {
    w.wave = 10;
    fighter(w.players[0], 28, 30);
    fighter(w.players[1], 48, 30);
    zombie(w, 40, 30, variants[COLOSSUS].hp, 1).kind = COLOSSUS;
    for (const offset of wideCells)
      ids.push(zombie(w, 42 + (offset % COLS), 30 + Math.floor(offset / COLS), 1, 50).id);
  });
  const expected = h.initial.zombies.map((z) => z.id);
  for (let n = 0; n < 6; n++) {
    h.step({}, true);
    const copy = h.recovered();
    assert.deepEqual(
      copy.zombies.map((z) => z.id),
      expected,
    );
    assert.equal(copy.zombies.find((z) => z.kind === COLOSSUS).x, 42);
    for (const [k, id] of ids.entries()) {
      const other = copy.zombies.find((z) => z.id === id);
      assert.equal(other.x + other.y * COLS, 40 + 30 * COLS + wideCells[k]);
    }
    assert.equal(copy.kills, 0);
  }
  assert.deepEqual(
    h.sectors.map((s) => Object.keys(s.m.holds)),
    [[], []],
  );
});

test("a launched grenade crosses a border and credits both sides once through host recovery", () => {
  const h = setup((w) => {
    w.wave = 16;
    fighter(w.players[0], 38, 30);
    zombie(w, 41, 30, 5);
    zombie(w, 44, 30, 5);
    zombie(w, 48, 30, 5);
  });
  const flight = equipment[LAUNCHER].flight;
  h.step({ 1: { ...idle(), slot: LAUNCHER, ax: 5 * S, fire: 1 } }, true);
  for (let i = 0; i < flight + 6; i++) {
    const w = h.recovered();
    const p = w.players.find((a) => a.id === 1);
    assert.equal(p.drum, 5);
    if (i < flight) {
      assert.equal(w.grenades.length, 1);
      assert.equal(w.grenades[0].kind, LAUNCHER);
      assert.equal(w.grenades[0].end - w.tick, flight - i);
      assert.equal(w.kills, 0);
    } else {
      assert.equal(w.grenades.length, 0);
      assert.equal(w.kills, 2);
      assert.equal(p.kills, 2);
      assert.ok(w.zombies.some((z) => z.x === 48 && z.hp === 5));
    }
    h.step({}, true);
  }
});

test("two shooters on opposite sides of a car trigger one chain even across recovery", () => {
  const car = props.find((p) => p.x === 95 && p.y === 65);
  const fuel = props.find((p) => p.x === 101 && p.y === 65);
  const h = setup((w) => {
    w.wave = 9;
    fighter(w.players[0], 91, 67);
    fighter(w.players[1], 104, 67);
    zombie(w, 94, 66);
    zombie(w, 99, 68);
  }, 2, 96);
  h.step({
    1: { ...idle(), slot: SNIPER, ax: 120, fire: 1 },
    2: { ...idle(), slot: SNIPER, ax: -120, fire: 1 },
  }, true);
  for (let i = 0; i < 6; i++) {
    const w = h.recovered();
    assert.equal(w.kills, 2);
    assert.equal(w.players.reduce((n, p) => n + p.kills, 0), 2);
    assert.equal(w.propDamage[car.id], car.hp);
    assert.equal(w.propDamage[fuel.id], fuel.hp);
    h.step({}, true);
  }
  for (const s of h.sectors) {
    assert.equal(s.terrain[car.id], 1);
    assert.equal(s.terrain[fuel.id], 0);
  }
});

test("a wooden box on a border opens for both areas and stays open after recovery", () => {
  const box = props.find((p) => p.x === 69 && p.y === 68);
  const h = setup((w) => {
    w.wave = 9;
    fighter(w.players[0], 66, 68);
    fighter(w.players[1], 76, 64);
  }, 2, 70);
  h.step({ 1: { ...idle(), slot: SNIPER, ax: 120, fire: 1 } }, true);
  for (let i = 0; i < 6; i++) {
    const w = h.recovered();
    assert.deepEqual(w.propDamage, { [box.id]: box.hp });
    assert.equal(w.crates.length, 1, "duplicate hits and recovery must not duplicate the drop");
    assert.equal(w.kills, 0);
    const restored = new Game([], 0, w);
    assert.equal(restored.terrain[box.id], 0);
    assert.equal(restored.terrain[box.id + 1], 1);
    h.step({}, true);
  }
  for (const s of h.sectors) assert.equal(s.terrain[box.id], 0);
  assert.equal(h.sectors.filter((s) => s.w.propDamage?.[box.id]).length, 1);
});
