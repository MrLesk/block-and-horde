import test from "node:test";
import assert from "node:assert/strict";
import { cellAddress, areaWidth, LEAVES, AREA_COUNT, CELL_COUNT } from "../src/area-address.ts";
import { AreaRouting, ownerAt } from "../src/area-routing.ts";
import { ArenaShards } from "../src/shards.ts";
import { coord, COLS, ROWS, HZ } from "../src/game.ts";
import { Authority, gameLinks } from "../src/authority.ts";
import { assignAreas } from "../src/areas.ts";
import { Borders } from "../src/borders.ts";

function ready(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    parent: i === 0 ? null : 1,
    path: i === 0 ? "self" : "lan",
    load: {
      tick: 4,
      rttMs: i % 25,
      stepMs: 1,
      delayMs: 35,
      bytesPerSecond: 2000,
      queuedBytes: 0,
      hidden: false,
    },
  }));
}
function assign(n) {
  const shards = new ArenaShards();
  const candidates = shards.candidates(1, ready(n), 10, 0);
  const grants = assignAreas(120, candidates, []);
  const world = {
    players: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: coord(1), y: coord(1) })),
    zombies: [],
    tick: 10,
  };
  shards.split(world, grants);
  return { shards, grants, world };
}
test("a larger room admits more coordinators and can split one camp into 16 ranges", () => {
  for (const [players, expected, count] of [
    [10, 2, 2],
    [32, 4, 4],
    [64, 8, 8],
    [100, 13, 8],
    [128, 16, 16],
    [1000, 100, 16],
  ]) {
    const { shards, grants, world } = assign(players);
    assert.equal(shards.report().coordinators.length, expected);
    assert.equal(shards.stats.partitions, AREA_COUNT + count - 1);
    const g = grants[0];
    assert.equal(new Set(g.cells ?? [g.owner, g.east]).size, count);
    assert.ok(grants.slice(1).every((g) => !g.east && !g.cells));
    assert.ok(gameLinks(players) > expected || expected === 100);
    world.players = world.players.slice(0, 2);
    const empty = () => grants.map(({ owner, area, backups }) => ({ owner, area, backups }));
    shards.split(world, empty());
    assert.equal(shards.stats.partitions, AREA_COUNT + count - 1);
    world.tick += HZ * 4;
    shards.split(world, empty());
    assert.equal(shards.stats.partitions, AREA_COUNT);
  }
  const eligible = new ArenaShards();
  eligible.candidates(1, ready(100), 1, 0, 2);
  assert.ok(!eligible.available(2));
});
test("each fine tile has a unique owner and each owner only gets its own subscription", () => {
  const { world, grants } = assign(128);
  const root = new AreaRouting(),
    guests = new Map();
  const host = {
    host: true,
    id: 1,
    term: 3,
    sharding: true,
    postObservation(id, text) {
      assert.ok(text.length <= 512);
      const zone = new AreaRouting();
      assert.ok(zone.subscription(id, this.term, JSON.parse(text).v));
      guests.set(id, zone);
    },
  };
  root.publish(host, world.tick, grants);
  world.tick = 60;
  root.frame(host, world, {});
  const visited = new Set();
  for (let x = 0; x < COLS; x++)
    for (let y = 0; y < ROWS; y++) {
      const cell = cellAddress(x, y);
      visited.add(cell);
      const id = ownerAt(root.current(61), cell);
      assert.ok(id);
      assert.equal(ownerAt(guests.get(id).table, cell), id);
      for (const [other, guest] of guests) if (id !== other) assert.equal(ownerAt(guest.table, cell), 0);
    }
  assert.equal(visited.size, CELL_COUNT);
  assert.equal(visited.size, AREA_COUNT * LEAVES);
});
test("live membership is silent while stationary, on remaps and inside the same ownership", () => {
  const changes = new Borders(),
    inbox = new Borders(),
    sent = [];
  const fighter = { id: 9, x: coord(1), y: coord(1) };
  const world = { tick: 0, players: [fighter] };
  let holder = 2;
  const advance = () =>
    changes.track(
      world,
      1,
      7,
      (cell) => (cell >= 16 ? 4 : holder),
      (to, bytes) => {
        sent.push({ to, bytes });
        return true;
      },
    );
  for (; world.tick < 300; world.tick++) advance();
  holder = 3;
  advance();
  fighter.x = coord(areaWidth - 2);
  world.tick++;
  advance();
  assert.equal(sent.length, 0);
  fighter.x = coord(areaWidth);
  world.tick++;
  advance();
  assert.deepEqual(
    sent.map((e) => e.to),
    [3, 4],
  );
  assert.ok(sent.every((e) => e.bytes.length === 15));
  assert.equal(
    inbox.receive(sent[0].bytes, 6, () => true),
    false,
  );
  assert.equal(
    inbox.receive(sent[0].bytes, 7, () => false),
    false,
  );
  assert.equal(
    inbox.receive(sent[0].bytes, 7, (c) => c < 16),
    true,
  );
  assert.equal(
    inbox.receive(sent[0].bytes, 7, () => true),
    false,
  );
  world.tick++;
  world.players = [];
  advance();
  world.tick++;
  world.players = [fighter, { ...fighter, id: 10 }];
  advance();
  assert.deepEqual(
    sent.map((e) => e.bytes.length),
    [15, 15, 15, 21],
  );
  assert.equal(changes.stats.arrivals, 2);
  assert.equal(changes.stats.departures, 1);
});

test("late permission never extends the original owner's deadline, even when a grant is repeated", (t) => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const a = new Authority({
    id: 5,
    leaderId: 1,
    term: 3,
    cb: {},
    createBattle: (captain, transport) => ({ host: true, transport }),
    setupMessage() {},
    endBattle() {},
  });
  const control = (op, extra = {}) => a.receive(1, "#" + JSON.stringify({ term: 3, epoch: 1, op, ...extra }));
  control("prepare", { id: 5, count: 8 });
  const canOrder = a.layer.transport.allowed;
  a.active = true;
  a.request = now;
  now += 200;
  control("go", { remaining: 500 });
  assert.ok(canOrder());
  now += 300;
  assert.equal(canOrder(), false);
  assert.ok(a.requestLease());
  now += 100;
  a.grant(150);
  assert.ok(canOrder());
  a.grant(7500);
  now += 60;
  assert.equal(canOrder(), false);
  assert.ok(a.requestLease());
  a.grant(8000);
  assert.equal(canOrder(), false);
  a.clear();
});

test("losing a player during preparation cancels the setup and still handles their departure", () => {
  const room = { id: 1, host: true, paths: new Map([[2, "direct"]]), setupMessage() {}, endBattle() {} };
  const a = new Authority(room);
  a.layer = {};
  a.captain = 2;
  assert.equal(a.left(3), false);
  assert.equal(a.active, false);
  assert.equal(a.layer, undefined);
});

test("a busy connection only retries unsent masks and a stable live map stays silent", () => {
  const router = new AreaRouting(),
    { world, grants } = assign(10);
  let busy = true;
  const sends = [];
  const room = {
    id: 1,
    host: true,
    term: 1,
    sharding: true,
    paths: new Map([[2, "direct"]]),
    postObservation(id, text) {
      sends.push(id);
      return id !== 2 || !busy;
    },
  };
  router.publish(room, 60, grants);
  world.tick = 60;
  router.frame(room, world, {});
  const n = sends.length;
  assert.ok(sends.includes(2));
  busy = false;
  for (world.tick = 61; world.tick < 700; world.tick++) {
    if (world.tick % 30 === 0) router.publish(room, world.tick, grants);
    router.frame(room, world, {});
  }
  assert.deepEqual(sends.slice(n), [2]);
  assert.equal(router.borders.stats.packets, 0);
  assert.equal(router.totals.maps, 1);
  assert.ok(router.current(700));
});
