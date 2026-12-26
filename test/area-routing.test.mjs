import assert from "node:assert/strict";
import { test } from "node:test";
import { areaOf, areaWidth, AREA_COLS, AREA_COUNT, AREA_ROWS } from "../src/area-address.ts";
import { AreaDirectory, assignAreas, roomSalt } from "../src/areas.ts";
import { AreaRouting, decodePulse } from "../src/area-routing.ts";
import { Fights } from "../src/fights.ts";
import { Game, H, HZ, W, checkpointHash, coord, idle } from "../src/game.ts";
import { Planner } from "../src/placement.ts";
import { StepDecoder, StepEncoder, decodeInput, encodeInput, markFacingOnly } from "../src/wire.ts";
import { startingWorld, driveCommand } from "./workload.ts";
import { Branches, GROUP_INPUT } from "../src/fanout.ts";

const peer = (id, opts = {}) => ({
  id,
  parent: id === 1 ? null : 1,
  path: id === 1 ? "self" : "direct",
  load: {
    tick: 100,
    stepMs: 1,
    delayMs: 70,
    rttMs: 5,
    bytesPerSecond: 246,
    queuedBytes: 0,
    hidden: false,
    ...opts,
  },
});
const areaMap = (owners, version = 1, start = 1) => ({
  type: "areas",
  term: 4,
  version,
  start,
  owners: Array.from({ length: AREA_COUNT }, (_, i) => owners[i % owners.length]),
});

test("players address every area without browser IDs, including edges of the arena", () => {
  const values = new Set();
  for (let y = 0; y < AREA_ROWS; y++)
    for (let x = 0; x < AREA_COLS; x++) {
      const area = 1 + x + y * AREA_COLS;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0.9],
        [0.7, 1],
      ]) {
        const pos = {
          x: (x * W) / AREA_COLS + dx * (W / AREA_COLS - 1),
          y: (y * H) / AREA_ROWS + dy * (H / AREA_ROWS - 1),
        };
        assert.equal(areaOf(pos), area);
        values.add(area);
      }
    }
  assert.equal(values.size, AREA_COUNT);
  assert.equal(areaOf({ x: W, y: H }), AREA_COUNT);
  assert.equal(areaOf({ x: -1, y: -1 }), 1);
});

test("every area survives the original 8-byte packet, button states, aiming limits and helper batches", () => {
  const branches = new Branches();
  branches.assign(23, 7);
  for (let area = 0; area <= AREA_COUNT; area++) {
    for (const sign of [-1, 1]) {
      const cmd = {
        ...idle(),
        ax: sign * W,
        ay: -sign * H,
        dx: sign,
        dy: -sign,
        action: 3,
        fire: 2,
        sample: 65535,
        ...(area ? { area } : {}),
      };
      const packet = encodeInput(cmd);
      assert.equal(packet.length, 8);
      assert.deepEqual(decodeInput(packet), cmd);
      const group = new Uint8Array([GROUP_INPUT, 23, 0, 0, 0, ...packet]);
      const seen = [];
      branches.inputs(7, group, (id, data) => seen.push([id, data]));
      assert.deepEqual(seen, [[23, cmd]]);
    }
  }
  assert.equal(decodeInput(encodeInput({ ...idle(), area: 31 })), undefined);
});

test("resource checks apply to quiet areas and backups even when no healthy browser remains", () => {
  const unfit = [
    peer(1, { hidden: true }),
    { ...peer(2), load: undefined },
    { ...peer(3), warming: true },
    peer(4, { stepMs: 20 }),
    peer(5, { queuedBytes: 100000 }),
    peer(6, { delayMs: 720 }),
    peer(7, { delayMs: null }),
    peer(8, { bytesPerSecond: 0 }),
    { ...peer(9), path: "offline" },
  ];
  for (const g of assignAreas(772, unfit, [])) {
    assert.equal(g.owner, null);
    assert.deepEqual(g.backups, []);
  }
  const one = assignAreas(772, [...unfit, peer(10)], []);
  assert.equal(one.length, AREA_COUNT);
  assert.ok(one.every((g) => g.owner === 10 && !g.backups.length));
  const two = assignAreas(772, [peer(11), ...unfit, peer(10)], []);
  assert.equal(new Set(two.map((g) => g.owner)).size, 2);
  for (const g of two) assert.deepEqual([g.owner, ...g.backups].sort(), [10, 11]);
});

test("weighted rendezvous only moves areas won by a new browser and is independent of roster order", () => {
  const peers = [peer(1), peer(2), peer(3), peer(4)];
  let moves = 0,
    strong = 0;
  for (let i = 0; i < 128; i++) {
    const salt = roomSalt("salt" + i);
    const before = assignAreas(salt, peers, []);
    const after = assignAreas(salt, [...peers, peer(5)], []);
    assert.deepEqual(assignAreas(salt, peers.toReversed(), []), before);
    for (const [j, g] of after.entries()) {
      if (g.owner !== before[j].owner) {
        assert.equal(g.owner, 5);
        assert.equal(g.backups[0], before[j].owner);
        moves++;
      }
      assert.equal(new Set([g.owner, ...g.backups]).size, 3);
    }
    const weighted = assignAreas(salt, [peer(1), peer(2, { stepMs: 12 })], []);
    strong += weighted.filter((g) => g.owner === 1).length;
  }
  const total = 128 * AREA_COUNT;
  assert.ok(moves / total > 0.16 && moves / total < 0.24);
  assert.ok(strong / total > 0.6 && strong / total < 0.73);
});

test("a fight can span multiple addresses, and pacing at the edge does not churn grants", () => {
  const f = new Fights();
  const players = [areaWidth - 1, areaWidth, areaWidth + 1, 4 * areaWidth - 1, 4 * areaWidth].map(
    (x, i) => ({ id: i + 1, x: coord(x), y: coord(2) }),
  );
  const peers = players.map((p) => peer(p.id));
  const groups = f.groups(1, players);
  assert.deepEqual(
    groups.map((g) => g.areas),
    [
      [1, 2],
      [4, 5],
    ],
  );
  const fights = new Planner().plan(1, groups, peers);
  const dir = new AreaDirectory();
  const first = dir.plan(20, 1, peers, fights);
  assert.equal(first[0].owner, first[1].owner);
  assert.equal(first[3].owner, first[4].owner);
  assert.notEqual(first[0].owner, first[3].owner);
  const quiet = dir.plan(20, 2, peers, []);
  assert.deepEqual(
    quiet.map((g) => g.owner),
    first.map((g) => g.owner),
  );
  assert.ok(quiet.some((g) => g.cooling));
  const expired = dir.plan(20, 1 + HZ * 8, peers, []);
  assert.deepEqual(expired, assignAreas(20, peers, []));
  dir.plan(20, 300, peers, fights);
  const lost = first[0].owner;
  const emergency = dir.plan(
    20,
    301,
    peers.filter((p) => p.id !== lost),
    [],
  );
  assert.ok(emergency.every((g) => g.owner !== lost && !g.backups.includes(lost)));
});

test("maps reject stale terms, versions, contradictory same-version owners and malformed grants", () => {
  const routes = new AreaRouting();
  assert.ok(routes.stage(areaMap([1, 2], 7), 4));
  for (const bad of [
    areaMap([1, 3], 7),
    areaMap([1, 2], 6),
    areaMap([-1], 8),
    { ...areaMap([1], 8), owners: [1] },
    { ...areaMap([1], 8), term: 3 },
  ]) {
    assert.equal(routes.stage(bad, 4), false);
  }
  assert.equal(routes.table.version, 7);
  assert.ok(routes.stage(areaMap([1, 3], 8, 61), 4));
  assert.equal(routes.stage(areaMap([1, 3], 9, 60), 4), false);
  assert.equal(routes.table.version, 8);
});

function trial(n = 4) {
  const sent = [];
  const rooms = Array.from({ length: n }, (_, j) => ({
    id: j + 1,
    host: j === 0,
    term: 4,
    routes: new AreaRouting(),
    postObservation(to, text) {
      const { type, v } = JSON.parse(text);
      if (type === "areas") {
        assert.ok(rooms[to - 1].routes.subscription(to, this.term, v));
        return;
      }
      const msg = decodePulse(v);
      assert.ok(msg);
      sent.push({ from: this.id, to, msg });
    },
  }));
  function deliver() {
    while (sent.length) {
      const { from, to, msg } = sent.shift();
      const peer = rooms[to - 1];
      peer.routes.receive(peer, from, msg);
    }
  }
  const players = rooms.map((p, i) => ({ id: p.id, x: 15 + (i * W) / AREA_COLS, y: 30 }));
  const world = { tick: 0, players };
  const host = rooms[0];
  const advance = (end, process = true) => {
    while (world.tick < end) {
      const inputs = Object.fromEntries(
        players.map((p) => [p.id, Object.freeze({ ...idle(), fire: 1, area: 1 })]),
      );
      for (const room of rooms) room.routes.frame(room, world, inputs);
      world.tick++;
      if (process) deliver();
    }
  };
  return { host, rooms, sent, deliver, advance, players };
}

test("every addressed input is verified exactly once across a border and a map handover", () => {
  const { host, rooms, deliver, advance, players } = trial();
  host.routes.stage(areaMap([1, 2, 3, 4]), host.term);
  advance(22);
  players[0].x += W / AREA_COLS;
  host.routes.publish(
    host,
    22,
    areaMap([3, 2, 4, 1]).owners.map((owner) => ({ owner })),
  );
  deliver();
  advance(300);
  const t = host.routes.totals;
  assert.equal(t.assigned, 1200);
  assert.equal(t.verifiedInputs, t.assigned);
  assert.equal(t.mismatches + t.missed, 0);
  assert.equal(t.corrected, 900);
  assert.ok(t.verifiedRemoteInputs > 0);
  assert.ok(rooms.every((p) => p.routes.totals.received > 0));
  assert.ok(rooms.some((p) => p.routes.totals.learned > 0));
  advance(480);
  assert.equal(t.assigned, 360 * rooms.length, "an expired map must stop routing");
});

test("late, forged or repeated receipts cannot alter area ownership or count twice", () => {
  const { host, rooms, sent, advance, deliver } = trial(3);
  host.routes.stage(areaMap([2, 3, 1]), host.term);
  advance(60, false);
  const note = sent.find((n) => n.from === 2).msg;
  const map = structuredClone(host.routes.table);
  const before = host.routes.totals.verified;
  for (const msg of [
    { ...note, term: 8 },
    { ...note, id: 3 },
    { ...note, tick: 120 },
    { ...note, version: 0 },
  ])
    host.routes.receive(host, 2, msg);
  assert.equal(host.routes.totals.verified, before);
  host.routes.receive(host, 2, { ...note, digest: note.digest + 1 });
  deliver();
  assert.equal(host.routes.totals.mismatches, 1);
  const accepted = host.routes.totals.verified;
  host.routes.receive(host, 2, note);
  assert.equal(host.routes.totals.verified, accepted);
  assert.deepEqual(host.routes.table, map);
});

test("the area mask grants only the recipient's areas and revokes them on a newer version", () => {
  const r = new AreaRouting();
  assert.ok(r.subscription(17, 7, [7, 1, 1, (1 << 29) + 1]));
  assert.equal(r.table.owners[0], 17);
  assert.equal(r.table.owners[29], 17);
  assert.equal(r.table.owners.filter(Boolean).length, 2);
  assert.ok(r.subscription(17, 7, [7, 2, 61, 0]));
  assert.ok(r.table.owners.every((id) => !id));
  for (const v of [[7, 1, 1, 1], [6, 3, 121, 3], [7, 3, 121, 2 ** 30], [7, 3, 121, -1], [7, 3, 121], null])
    assert.equal(r.subscription(17, 7, v), false);
  for (const v of [null, [], [0, 1, 60, 2], [4, 1, 1, 1, 60, -1, 3], [4, 1, 1, 1, 60, 8, 2, 6]])
    assert.equal(decodePulse(v), undefined);
});

test("a line of bystanders does not merge unrelated fights across the entire map", () => {
  const line = Array.from({ length: 39 }, (_, i) => ({ id: i + 1, x: coord(i * 2 + 2), y: coord(29) }));
  const groups = new Fights().groups(0, line);
  assert.ok(groups.length >= 3);
  assert.equal(groups.flatMap((f) => f.members).length, line.length);
  const addresses = groups.flatMap((f) => f.areas);
  assert.equal(addresses.length, new Set(addresses).size);
});

// Real WebRTC delivery can change which sample lands in a step. Replaying a
// fixed sample order separately lets us compare the two packet streams exactly.
for (const [players, layout] of [
  [10, "crowd"],
  [100, "split"],
  [10, "bridge"],
]) {
  test(`area preview preserves every game packet and step for ${players} players in ${layout}`, () => {
    const world = startingWorld(players, 24819, layout);
    const ordinary = new Game([], 0, structuredClone(world));
    const preview = new Game([], 0, structuredClone(world));
    const follower = new Game([], 0, structuredClone(world));
    const off = new StepEncoder(),
      on = new StepEncoder(),
      decode = new StepDecoder();
    const fights = new Fights(),
      planner = new Planner(),
      dir = new AreaDirectory();
    const { host, rooms, deliver } = trial();
    const candidates = world.players.map(({ id }) =>
      id <= rooms.length ? peer(id) : { ...peer(id), load: undefined },
    );
    const steps = HZ * 12;
    for (let tick = 0; tick < steps; tick++) {
      if (tick % HZ === 0) {
        // Keep playing when the live coordinator stops qualifying for area work.
        candidates[0].load.hidden = tick >= HZ * 4 && tick < HZ * 9;
        const groups = fights.groups(tick, preview.w.players);
        const plan = planner.plan(host.id, groups, candidates);
        host.routes.publish(host, tick, dir.plan(487, tick, candidates, plan));
      }
      const clean = {},
        addressed = {};
      for (const p of preview.w.players) {
        const cmd = { ...driveCommand(tick, p.id, layout), sample: (65500 + tick) & 65535 };
        const area = tick === 70 ? 1 : areaOf(p);
        clean[p.id] = decodeInput(encodeInput(cmd));
        addressed[p.id] = decodeInput(encodeInput({ ...cmd, area }));
      }
      const step = (game, inputs, encoder) => {
        markFacingOnly(game.w, inputs);
        if (game === preview) host.routes.frame(host, game.w, inputs);
        game.step(inputs, tick === 0);
        return encoder.encode({ seq: tick + 1, inputs, skip: tick === 0 });
      };
      const packet = step(preview, addressed, on);
      assert.deepEqual(packet, step(ordinary, clean, off));
      fights.observe(tick + 1, preview.events);
      const update = decode.decode(packet, 2);
      for (const p of rooms.slice(1)) p.routes.frame(p, follower.w, update.inputs);
      deliver();
      follower.step(update.inputs, update.skip);
      assert.equal(checkpointHash(ordinary.w), checkpointHash(preview.w));
      assert.equal(checkpointHash(preview.w), checkpointHash(follower.w));
    }
    const checks = host.routes.totals;
    assert.ok(checks.corrected > 0 && checks.verifiedRemoteInputs > 0);
    assert.equal(checks.missed + checks.mismatches + checks.legacy, 0);
    assert.equal(checks.verifiedInputs, players * steps);
    assert.deepEqual(ordinary.w, preview.w);
    assert.deepEqual(ordinary.w, follower.w);
  });
}
