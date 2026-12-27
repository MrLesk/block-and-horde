import { test } from "node:test";
import assert from "node:assert/strict";
import { AREA_COUNT, areaWidth, tileArea } from "../src/area-address.ts";
import { AreaRouting } from "../src/area-routing.ts";
import { ArenaShards } from "../src/shards.ts";
import { Game, ACTIVE_LIMIT, COLS, HZ, TURRET, variants, coord, terrain, checkpointHash, idle } from "../src/game.ts";
import { StepDecoder, StepEncoder, packMoves, unpackMoves } from "../src/wire.ts";
import { catchUp, RecentSteps } from "../src/recovery.ts";

function player(id, rttMs = 10, extra = {}) {
  return {
    id,
    parent: id === 1 ? null : 1,
    path: id === 1 ? "self" : "lan",
    load: {
      tick: 4,
      rttMs,
      stepMs: 1,
      delayMs: 35,
      bytesPerSecond: 2000,
      queuedBytes: 0,
      hidden: false,
      ...extra,
    },
  };
}
const map = { type: "areas", term: 3, version: 5, start: 1, owners: Array(AREA_COUNT).fill(2) };
function setup() {
  const shards = new ArenaShards();
  shards.candidates(1, [player(1), player(2), player(3)], 4, 100);
  const game = new Game([1, 2, 3], 7819);
  const w = game.w;
  w.tick = 4;
  w.wave = 1;
  w.intermission = 0;
  w.spawning = 0;
  const x = areaWidth - 1,
    y = 9;
  for (const p of w.players) {
    p.x = coord(x + 7);
    p.y = coord(9);
  }
  const z = { id: 123, x, y, delay: 4, from: x + y * COLS, moved: 1, hit: 0, hp: 1, kind: 0 };
  assert.ok(!terrain[z.from] && !terrain[z.from + 1]);
  w.zombies = [z];
  game.crowd[z.from] = z.id;
  return { game, z, shards };
}
function schedule({ game, shards }, assignment = map, from = 2) {
  const peer = new ArenaShards();
  const worker = new Game([], 0, structuredClone(game.w));
  shards.schedule({ id: 1, term: 3, host: true }, game, assignment);
  let reply;
  peer.schedule(
    {
      id: from,
      term: 3,
      host: false,
      send: (d) => {
        reply = d;
        return true;
      },
    },
    worker,
    assignment,
  );
  assert.deepEqual(worker.w, game.w);
  return reply;
}
test("a bounded star ranks measured one-hop capacity, excludes weak links and changes hub", () => {
  const shards = new ArenaShards();
  const peers = [
    player(1),
    player(2, 50),
    player(3, 10),
    player(4, 8, { stepMs: 14 }),
    player(5, 9),
    player(6, 0, { hidden: true }),
    player(7, 0, { stepMs: 19 }),
    { ...player(8, 1), parent: 2 },
    player(9, null),
    player(10, 110),
    { ...player(11, 1), warming: true },
    player(12, 1, { queuedBytes: 65536 }),
  ];
  shards.candidates(1, peers, 4, 50);
  assert.deepEqual(shards.report().coordinators, [5, 3]);
  shards.candidates(1, peers, 5, 1400);
  assert.deepEqual(new Set(shards.report().coordinators), new Set([2, 3, 4, 5]));
  shards.reset();
  shards.candidates(2, peers, 6, 1400);
  assert.deepEqual(shards.report().coordinators, [8]);
  shards.candidates(2, [], 7, 1400);
  assert.deepEqual(shards.report().coordinators, []);
});
test("a hot area splits, reaches both owners on the same step and cools before merging", () => {
  const { game, shards } = setup();
  const world = game.w;
  world.zombies = Array.from({ length: 56 }, (_, i) => ({
    x: i % areaWidth,
    y: 1 + Math.floor(i / areaWidth),
  }));
  const grants = () => map.owners.map((owner, i) => ({ area: i + 1, owner, backups: [3] }));
  const hot = grants();
  shards.split(world, hot);
  assert.equal(hot[0].east, 3);
  assert.equal(hot.filter((g) => g.east).length, 1);
  const root = new AreaRouting(),
    a = new AreaRouting(),
    b = new AreaRouting();
  const host = {
    id: 1,
    term: 3,
    host: true,
    postObservation(id, str) {
      const data = JSON.parse(str);
      assert.ok((id === 2 ? a : b).subscription(id, 3, data.v));
    },
  };
  root.publish(host, world.tick, hot);
  world.tick = 60;
  root.frame(host, world, {});
  a.frame({ id: 2, host: false }, world, {});
  b.frame({ id: 3, host: false }, world, {});
  assert.equal(a.current(61).owners[0], 2);
  assert.equal(a.current(61).east[0], 0);
  assert.equal(b.current(61).owners[0], 0);
  assert.equal(b.current(61).east[0], 3);
  const cool = grants();
  world.zombies = [];
  shards.split(world, cool);
  assert.equal(cool[0].east, 3);
  world.tick += 4 * HZ;
  const merged = grants();
  shards.split(world, merged);
  assert.equal(merged[0].east, undefined);
  assert.equal(shards.stats.merges, 1);
});
test("a remote decision replaces the hub search and moves across a border exactly once", () => {
  const state = setup(),
    { game, z, shards } = state;
  const result = schedule(state);
  const origin = tileArea(z.x, z.y);
  assert.equal(shards.receive(2, result, 3, map), true);
  assert.equal(shards.receive(2, result, 3, map), false);
  game.paths = () => assert.fail("the hub ran the delegated path search");
  const replica = new Game([], 0, structuredClone(game.w));
  replica.paths = () => assert.fail("the passive browser ran a path search");
  for (let i = 5; i <= 8; i++) {
    const turn = shards.turn(i, map, 3);
    game.step({}, false, turn?.orders);
    const moves = turn?.finish();
    replica.step({}, false, moves);
    assert.deepEqual(replica.w, game.w);
  }
  assert.equal(tileArea(z.x, z.y), origin + 1);
  assert.equal(shards.stats.applied, 1);
  assert.equal(z.delay, variants[0].stepTicks);
  z.delay = 4;
  const next = { ...map, version: 6, owners: map.owners.map((v, i) => (i === origin ? 3 : v)) };
  assert.ok(schedule(state, next, 3));
  assert.equal(shards.stats.assigned, 2);
});
test("a planned turret pursuit cannot override a player who moves into a tie", () => {
  const state = setup();
  const { game, z, shards } = state;
  const start = z.x;
  game.place(start - 3, z.y, TURRET, 1);
  const p = game.w.players[0];
  p.x = coord(start + 4);
  assert.ok(shards.receive(2, schedule(state), 3, map));
  const replica = new Game([], 0, structuredClone(game.w));
  for (let i = 5; i <= 8; i++) {
    const frame = { 1: { ...idle(), dx: -1 } };
    const turn = shards.turn(i, map, 3);
    game.step(frame, false, turn?.orders);
    replica.step(frame, false, turn?.finish());
    assert.deepEqual(replica.w, game.w);
  }
  assert.equal(p.x, coord(start + 3));
  assert.equal(z.x, start + 1);
});
test("only the chosen channel, term, version, roster and time can supply a result", () => {
  const state = setup(),
    { shards } = state;
  const result = schedule(state);
  assert.equal(shards.receive(3, result, 3, map), false);
  assert.equal(shards.receive(2, result, 4, map), false);
  assert.equal(shards.receive(2, result, 3, { ...map, version: 6 }), false);
  for (const i of [0, 1, 5, 9, 13, 17]) {
    const bad = result.slice();
    bad[i] ^= 255;
    assert.equal(shards.receive(2, bad, 3, map), false);
  }
  assert.equal(shards.receive(2, result.slice(1), 3, map), false);
  shards.turn(8, map, 3);
  assert.equal(shards.receive(2, result, 3, map), false);
  assert.equal(shards.stats.expired, 1);
  assert.equal(shards.stats.received, 0);
});
test("a wave ending or a new assignment cancels work without penalizing the owner", () => {
  for (const reason of ["wave", "accepted", "map"]) {
    const state = setup();
    const { game, shards } = state;
    const result = schedule(state);
    if (reason === "accepted") assert.ok(shards.receive(2, result, 3, map));
    if (reason === "map") {
      shards.turn(5, { ...map, version: 6 }, 3);
    } else {
      game.w.tick = 5;
      game.w.zombies = [];
      game.w.intermission = 60;
      shards.schedule({ id: 1, term: 3, host: true }, game, map);
    }
    assert.equal(shards.receive(2, result, 3, map), false);
    assert.equal(shards.turn(8, map, 3), undefined);
    assert.equal(shards.stats.expired, 0);
    assert.ok(shards.available(2));
  }
});
test("a failed owner, changed map or knockback invalidates outstanding work", () => {
  for (const reason of ["departure", "map", "knockback", "term"]) {
    const state = setup(),
      { game, z, shards } = state;
    assert.ok(shards.receive(2, schedule(state), 3, map));
    if (reason === "departure") shards.forget(2);
    if (reason === "knockback") game.shift(z, z.from + 1);
    const table = reason === "map" ? { ...map, version: 6 } : map;
    const turn = shards.turn(8, table, reason === "term" ? 4 : 3);
    assert.equal(turn?.orders.pick(z), undefined);
  }
});
test("a stalled spoke is excluded after three missed batches, then can requalify", () => {
  const { shards, game } = setup();
  for (let i = 4; i <= 12; i += 4) {
    game.w.tick = i;
    shards.schedule({ id: 1, host: true, term: 3 }, game, map);
    shards.turn(i + 4, map, 3);
  }
  const peers = [player(1), player(2), player(3)];
  shards.candidates(1, peers, 20, 50);
  assert.deepEqual(shards.report().coordinators, [3]);
  shards.candidates(1, peers, 20 + 6 * HZ, 50);
  assert.ok(shards.report().coordinators.includes(2));
});
test("two areas cannot move into the same cell or use an old move to pass through a new wall", () => {
  const { game, z } = setup();
  const other = { ...z, x: z.x + 2, id: z.id + 1, delay: 1, from: z.from + 2 };
  z.delay = 1;
  game.w.zombies.push(other);
  game.crowd[other.from] = other.id;
  const arrivals = [];
  game.step({}, false, { pick: (a) => (a === z ? 2 : 4), record: (a, ok) => arrivals.push(ok) });
  assert.deepEqual(arrivals, [true, false]);
  assert.notDeepEqual([z.x, z.y], [other.x, other.y]);
  const s = setup();
  s.game.place(areaWidth, 9);
  s.z.delay = 1;
  let accepted;
  s.game.step({}, false, { pick: () => 2, record: (_, ok) => (accepted = ok) });
  assert.equal(accepted, false);
  assert.equal(s.z.x, areaWidth - 1);
});
test("four-bit actions preserve even and odd turns, full loads, input offsets and catch-up", () => {
  for (const n of [1, 2, 13, ACTIVE_LIMIT]) {
    const actions = Uint8Array.from({ length: n }, (_, i) => i % 14);
    const bytes = new Uint8Array(Math.ceil(n / 2));
    packMoves(bytes, 0, actions);
    assert.deepEqual(unpackMoves(bytes, 0, n), actions);
    assert.equal(unpackMoves(bytes.subarray(1), 0, n), undefined);
  }
  assert.equal(unpackMoves(Uint8Array.of(0xf), 0, 1), undefined);
  assert.equal(unpackMoves(Uint8Array.of(0x10), 0, 1), undefined);
  const { game } = setup(),
    stale = structuredClone(game.w);
  const encoder = new StepEncoder(),
    decoder = new StepDecoder(),
    recent = new RecentSteps();
  for (let seq = 5; seq <= 9; seq++) {
    const inputs = { 2: { ...idle(), sample: seq * 3 } };
    const moves = seq === 8 ? Uint8Array.of(0) : undefined;
    game.step(inputs, false, moves);
    const data = encoder.packets({ type: "step", seq, skip: false, inputs, moves }, new Map()).forLink(2);
    const decoded = decoder.decode(data, 2);
    assert.equal(decoded.ack, seq * 3);
    assert.deepEqual(decoded.moves, moves);
    recent.remember(seq, data);
  }
  const proof = { tick: 9, hash: checkpointHash(game.w), recent: recent.encode(9) };
  assert.deepEqual(catchUp(stale, [1, 2, 3], proof, new StepDecoder(), 2), game.w);
});
