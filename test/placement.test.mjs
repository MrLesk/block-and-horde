import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, coord, checksum, HZ } from "../src/game.ts";
import { areaWidth } from "../src/area-address.ts";
import { Fights } from "../src/fights.ts";
import { Planner, unavailable } from "../src/placement.ts";
import { encodeLoad, decodeLoad, Meter, PlacementObserver } from "../src/placement-observer.ts";

const fighter = (id, x, y = 16) => ({ id, x: coord(x), y: coord(y) });
const west = [fighter(1, 6), fighter(2, 8), fighter(3, 10)];
const east = [fighter(4, 58), fighter(5, 60), fighter(6, 62)];
const both = [...west, ...east];
const stats = (overrides = {}) => ({
  tick: 40,
  stepMs: 1.25,
  delayMs: 45,
  rttMs: 9,
  bytesPerSecond: 280,
  queuedBytes: 0,
  hidden: false,
  ...overrides,
});
const peer = (id, overrides, parent = 1) => ({
  id,
  parent,
  path: parent === null ? "self" : "lan",
  load: stats(overrides),
});
const host = peer(1, { delayMs: null, rttMs: null }, null);

test("fight IDs follow the largest overlaps and survive a short separation and input reordering", () => {
  const f = new Fights();
  const players = Object.freeze(both.map((p) => Object.freeze(p)));
  const [a, b] = f.groups(1, players);
  assert.deepEqual(a.members, [1, 2, 3]);
  assert.deepEqual(b.members, [4, 5, 6]);
  const next = f.groups(31, [fighter(1, 20), ...east.toReversed(), ...west.slice(1)]);
  assert.deepEqual(
    next.map((v) => v.id),
    [a.id, b.id],
  );
  assert.equal(next[0].members.length, 3);
  const split = f.groups(61, [fighter(1, 32), ...west.slice(1), ...east]);
  assert.equal(split.length, 3);
  assert.equal(split.find((v) => v.members.includes(2)).id, a.id);
  assert.equal(split.find((v) => v.members.includes(6)).id, b.id);
  assert.equal(new Set(split.map((v) => v.id)).size, 3);
  assert.deepEqual(split.find((v) => v.members.includes(1)).from, [a.id]);
});

test("sharing a moving zombie connects distant groups without writing to the world", () => {
  const f = new Fights();
  const game = new Game([1, 2, 3, 4, 5, 6], 12);
  for (const p of game.w.players) Object.assign(p, both[p.id - 1]);
  const z = { id: 700, kind: 2, x: 31, y: 17, hp: 2 };
  assert.equal(f.groups(0, game.w.players).length, 2);
  game.damageZombie(z, 1, game.w.players[1]);
  z.x++;
  game.damageZombie(z, 1, game.w.players[4]);
  const before = checksum(game.w);
  f.observe(1, game.events);
  const [shared, extra] = f.groups(30, game.w.players);
  assert.equal(extra, undefined);
  assert.equal(shared.shared, 1);
  assert.deepEqual(shared.from, [1, 2]);
  assert.equal(f.groups(1 + HZ * 4, game.w.players).length, 2);
  assert.equal(checksum(game.w), before);
  assert.equal(game.w.kills, 1);
});

test("a missed shot or one blast does not merge camps, repeated hits and shared repairs do", () => {
  const f = new Fights();
  const actions = (type) => [1, 6].map((who) => ({ type, x: coord(33), y: coord(12), who }));
  f.observe(1, [...actions("fire"), ...actions("error"), ...actions("hit"), ...actions("kill")]);
  assert.equal(f.groups(1, both).length, 2);
  f.observe(16, actions("hit"));
  assert.equal(f.groups(16, both).length, 1);
  assert.equal(f.groups(130, both).length, 2);
  f.observe(131, actions("repair"));
  assert.equal(f.groups(140, both).length, 1);
  assert.equal(
    f.groups(
      141,
      both.filter((p) => p.id !== 6),
    ).length,
    2,
  );
});

test("two areas can prefer different connected players and report actual links separately from estimates", () => {
  const local = [
    host,
    peer(2),
    peer(3),
    peer(4, { rttMs: 80 }),
    peer(5, { rttMs: 4 }, 4),
    peer(6, { rttMs: 8 }, 4),
  ];
  const groups = new Fights().groups(0, both);
  const [a, b] = new Planner().plan(1, groups, local);
  assert.equal(a.suggested.id, 1);
  assert.equal(a.live.score.total, a.suggested.score.total);
  assert.equal(b.suggested.id, 4);
  assert.equal(b.suggested.meanMs, 6);
  assert.equal(b.suggested.measured, 2);
  assert.equal(b.suggested.indirect, 0);
  assert.equal(b.live.meanMs, 84);
  assert.equal(b.live.measured, 1);
  assert.equal(b.live.indirect, 2);
  assert.equal(b.live.unknown, 0);
  assert.equal(b.suggested.score.network, 4);
  for (const g of [a, b]) assert.equal(new Set([g.suggested.id, ...g.backups]).size, 3);
  const [, uncertain] = new Planner().plan(1, groups, [...local.slice(0, 5), peer(6, { rttMs: null }, 4)]);
  assert.equal(uncertain.live.unknown, 1);
  assert.equal(uncertain.live.meanMs, 82);
  assert.equal(uncertain.suggested.meanMs, 4);
  assert.equal(uncertain.suggested.unknown, 1);
});

test("a fast new browser must sustain an advantage, temporary changes do not switch ownership", () => {
  const planner = new Planner();
  const groups = new Fights().groups(1, [fighter(2, 20), fighter(3, 21), fighter(4, 22)]);
  const run = (ms, hidden = false) =>
    planner.plan(1, groups, [
      peer(1, { stepMs: 19 }, null),
      peer(2, { delayMs: 140 }),
      peer(3, { delayMs: 160 }),
      peer(4, { rttMs: ms, delayMs: ms + 35, hidden }),
    ])[0];
  assert.equal(run(300, true).suggested.id, 2);
  assert.equal(run(3).pending.wins, 1);
  assert.equal(run(3).suggested.id, 2);
  assert.equal(run(250).pending, undefined);
  assert.equal(run(3).pending.wins, 1);
  assert.equal(run(3).pending.wins, 2);
  const next = run(3);
  assert.equal(next.suggested.id, 4);
  assert.equal(next.reason, "improved");
  assert.equal(run(4).reason, "stable");
});

test("a crowd of nearly tied candidates can still take on a second distant camp", () => {
  const players = Array.from({ length: 100 }, (_, i) => fighter(i + 1, i < 50 ? 8 : 62));
  const fights = new Fights().groups(0, players);
  const planner = new Planner();
  const run = (fast, exclude = 0) =>
    planner.plan(
      1,
      fights,
      players.map(({ id }) =>
        id === 1 ? host : peer(id, { rttMs: id === fast ? 1 : 2, hidden: !fast || id === exclude }),
      ),
    );
  assert.deepEqual(
    run(0).map((g) => g.suggested.id),
    [1, 1],
  );
  // The current best changes each second but every local browser
  // consistently beats asking player one to cover both camps.
  assert.deepEqual(run(52)[1].pending, { candidate: 52, wins: 1 });
  assert.deepEqual(run(51)[1].pending, { candidate: 52, wins: 2 });
  const result = run(53);
  assert.deepEqual(
    result.map((g) => g.suggested.id),
    [1, 52],
  );
  assert.equal(result[1].reason, "improved");
  assert.notEqual(run(51, 52)[1].suggested.id, 52);
});

test("a challenger that disappears or falls well behind the best loses its streak", () => {
  const planner = new Planner();
  const groups = new Fights().groups(0, east);
  const run = (ms, hidden = false) =>
    planner.plan(1, groups, [
      host,
      peer(4, { rttMs: ms, hidden }),
      peer(5, { rttMs: 2, hidden: !ms }),
      peer(6, { hidden: !ms }),
    ])[0];
  assert.equal(run(0, true).suggested.id, 1);
  assert.deepEqual(run(1).pending, { candidate: 4, wins: 1 });
  assert.deepEqual(run(1, true).pending, { candidate: 5, wins: 1 });
  assert.deepEqual(run(1).pending, { candidate: 5, wins: 2 });
  // An unhealthy candidate cannot be kept just because it had two wins.
  const last = planner.plan(1, groups, [host, peer(4, { rttMs: 0 }), peer(5, { rttMs: 90 }), peer(6)])[0];
  assert.equal(last.suggested.id, 1);
  assert.deepEqual(last.pending, { candidate: 4, wins: 1 });
});

test("a lost candidate promotes the first surviving backup, never a hidden or overloaded peer", () => {
  const planner = new Planner();
  const f = new Fights();
  const first = planner.plan(1, f.groups(1, west), [host, peer(2), peer(3)])[0];
  assert.equal(first.suggested.id, 1);
  assert.deepEqual(first.backups, [2, 3]);
  const next = planner.plan(3, f.groups(31, west.slice(1)), [peer(2, {}, 3), peer(3, {}, null)])[0];
  assert.equal(next.suggested.id, 2);
  assert.equal(next.reason, "promoted");
  assert.deepEqual(next.backups, [3]);
  const no = planner.plan(3, f.groups(61, west.slice(1)), [
    peer(2, { hidden: true }, 3),
    peer(3, { stepMs: 25 }, null),
  ])[0];
  assert.equal(no.suggested, null);
  assert.equal(no.reason, "unavailable");
  assert.deepEqual(no.backups, []);
  assert.equal(unavailable({ ...peer(4), load: undefined }), "no fresh sample");
  assert.equal(unavailable({ ...peer(3), path: "offline" }), "offline");
  assert.equal(unavailable(peer(4, { queuedBytes: 65536 })), "busy upload");
  assert.equal(unavailable(peer(4, { delayMs: 800 })), "late inputs");
});

test("work already assigned, simulation time, queues and rate influence placement", () => {
  const groups = new Fights().groups(1, east);
  const run = (load) =>
    new Planner().plan(1, groups, [host, peer(4, load), peer(5, { rttMs: 10 }), peer(6, { rttMs: 11 })])[0]
      .suggested.id;
  assert.equal(run({}), 4);
  for (const load of [{ stepMs: 18 }, { queuedBytes: 40000 }, { bytesPerSecond: 900000 }])
    assert.equal(run(load), 5);
  const [a, b] = new Planner().plan(
    1,
    new Fights().groups(0, both),
    both.map((p) => (p.id === 1 ? host : peer(p.id, { rttMs: 0 }))),
  );
  assert.equal(a.suggested.id, 1);
  assert.notEqual(b.suggested.id, 1);
  assert.equal(b.live.score.otherFights, 24);
});

test("backup copies prefer different forwarding branches where possible", () => {
  const [g] = new Planner().plan(1, new Fights().groups(0, east), [
    host,
    peer(2),
    peer(3),
    peer(4),
    peer(5, {}, 4),
    peer(6, {}, 4),
  ]);
  assert.equal(g.suggested.id, 4);
  assert.equal(g.backups.length, 2);
  assert.ok(g.backups.every((id) => id < 4));
});

test("timing counts each acknowledgement once across wrap, and distinguishes missing from zero RTT", () => {
  const m = new Meter(10, 200);
  m.input(65535, 40);
  m.input(0, 52);
  m.step(90, 0.1, 65535);
  m.step(130, 0.22, 0);
  m.step(540, 0.3, 0);
  const load = m.collect(1010, 30, 400, 7, false, 0);
  assert.deepEqual(
    load,
    stats({ tick: 30, stepMs: 0.3, delayMs: 78, rttMs: 0, bytesPerSecond: 200, queuedBytes: 7 }),
  );
  m.step(2100, 0.07);
  const absent = m.collect(3010, 90, 480, 0, true);
  assert.equal(absent.rttMs, null);
  assert.equal(absent.delayMs, null);
  assert.equal(absent.bytesPerSecond, 40);
  assert.equal(absent.hidden, true);
});

test("the small upstream message accepts only bounded numeric fields, including omitted measurements", () => {
  for (const load of [stats(), stats({ rttMs: null, delayMs: null, hidden: true })]) {
    const encoded = encodeLoad(load);
    assert.ok(encoded.length < 80);
    const msg = JSON.parse(encoded);
    assert.deepEqual(decodeLoad(msg.v), load);
    assert.deepEqual(Object.keys(msg), ["type", "v"]);
    for (const bad of [null, {}, "0", [...msg.v, 0], msg.v.slice(1)])
      assert.equal(decodeLoad(bad), undefined);
    for (let i = 0; i < msg.v.length; i++) {
      for (const x of [null, 1.1, NaN, 1e17, true, -2, {}])
        assert.equal(decodeLoad(msg.v.with(i, x)), undefined);
    }
  }
});

test("large groups have one assignment per fighter, even when only three real browsers can coordinate", () => {
  const players = Array.from({ length: 10000 }, (_, i) =>
    fighter(i + 1, 10 + (i % 4) * areaWidth, 10 + (i % 7)),
  );
  const peers = players.map(({ id }) =>
    id === 1 ? host : id <= 3 ? peer(id) : { ...peer(id), load: undefined },
  );
  const f = new Fights();
  const planner = new Planner();
  const proposals = planner.plan(1, f.groups(1, players), peers);
  assert.equal(proposals.length, 4);
  const ids = proposals.flatMap((p) => p.members);
  assert.equal(ids.length, players.length);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of proposals) assert.deepEqual([p.suggested.id, ...p.backups].sort(), [1, 2, 3]);
});

test("the observer needs advancing samples, ages them out, and discards old matches", () => {
  const observer = new PlacementObserver();
  const g = new Game([1, 2], 100);
  const room = {
    host: true,
    id: 1,
    term: 0,
    code: "ABCDEF",
    gameBytesSent: 0,
    branches: { parent: new Map() },
    peers: new Map([[2, { online: true }]]),
    pathFor: () => "lan",
    postObservation() {},
  };
  const submit = (tick, now) => observer.receive(2, JSON.parse(encodeLoad(stats({ tick }))).v, now);
  const check = (now) => {
    observer.evaluate(room, g.w, stats({ tick: g.w.tick, delayMs: null, rttMs: null }), now);
    return observer.latest.peers.find((p) => p.id === 2);
  };
  g.w.tick = 50;
  observer.step(room, g, 0, 0.1);
  submit(60, 300);
  submit(49, 400);
  submit(50, 450);
  assert.equal(observer.received, 1, "reject future samples and rate-limit bursts");
  assert.equal(unavailable(check(500)), "warming up");
  g.w.tick = 110;
  submit(49, 2500);
  assert.equal(observer.received, 1, "a repeated sample cannot renew its own lifetime");
  submit(110, 2510);
  assert.equal(unavailable(check(2600)), undefined);
  assert.equal(unavailable(check(10100)), "no fresh sample");
  submit(110, 10300);
  assert.equal(unavailable(check(10400)), "no fresh sample");
  g.w.tick = 111;
  submit(111, 10500);
  assert.equal(unavailable(check(10600)), "warming up");
  observer.forget(2);
  assert.equal(unavailable(check(10700)), "no fresh sample");
  for (let i = 0; i < 145; i++) check(11000 + i);
  assert.equal(observer.report().history.length, 120);
  assert.ok(!JSON.stringify(observer.report()).includes(room.code));
  observer.step(room, new Game([1, 2], 101), 13000, 0.2);
  assert.equal(observer.latest, undefined);
  assert.equal(observer.routes.table, undefined);
  assert.equal(observer.received, 0);
});
