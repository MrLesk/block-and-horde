import test from "node:test";
import assert from "node:assert/strict";
import { Candidates, Workload } from "../src/regions/capacity.ts";
import { Regions } from "../src/regions/session.ts";
import { Game } from "../src/game.ts";
import { Room } from "../src/room.ts";
import { Links, discoveryServers } from "../src/regions/links.ts";
import { LobbyPool } from "../src/regions/lobby.ts";

test("the lobby uses two fresh replies, measures lag itself and ignores indirect or relayed peers", () => {
  const pool = new LobbyPool();
  const ids = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const r = {
    peers: new Map(ids.map((id) => [id, { online: id !== 8, viaTurn: id === 4, ms: id === 5 ? 187 : 25 }])),
    unready: new Set(),
    paths: new Map(ids.map((id) => [id, "direct"])),
    branches: { parent: new Map([[6, 3]]) },
    pathFor: (id) => (id === 7 ? "relayed" : "direct"),
  };
  const pending = new Map();
  const probe = (t) => {
    pending.clear();
    pool.poll(r, t, (id, token) => pending.set(id, token));
    assert.deepEqual([...pending.keys()], [2, 3, 9, 10]);
    for (const [id, token] of pending) {
      pool.record(id, token, id === 9 ? 1800 : 125, t + (id === 2 ? 64 : id === 3 ? 40 : 135));
      pool.record(id, token, 1, t + 2);
    }
  };
  probe(1000);
  assert.deepEqual(pool.candidates(r, 1500), []);
  probe(2000);
  assert.deepEqual(pool.candidates(r, 2500), [3, 2]);
  r.unready.add(3);
  assert.deepEqual(pool.candidates(r, 2500), [2], "waiting guests cannot run an area");
  r.unready.clear();
  r.peers.get(3).online = false;
  assert.deepEqual(pool.candidates(r, 3000), [2]);
  pool.forget(2);
  assert.deepEqual(pool.candidates(r, 3000), []);
  r.peers.get(3).online = true;
  pool.clear();
  probe(4000);
  probe(5000);
  assert.deepEqual(pool.candidates(r, 30000), []);
});

test("a viewer needs spare computing time before promotion and after a slow period", () => {
  let ms = 1700,
    runs = 0;
  const w = new Workload(() => {
    runs++;
    return ms;
  });
  assert.equal(w.measure(false, true, true, 100).ok, false);
  ms = 300;
  assert.equal(w.measure(false, true, true, 4000).ok, false);
  assert.equal(runs, 1);
  assert.equal(w.measure(false, true, true, 8200).ok, true);
  assert.equal(runs, 2);
  assert.equal(w.measure(false, false, true, 8201).ok, false);
  assert.equal(w.measure(false, true, false, 8201).ok, false);
  for (let i = 1; i <= 7; i++) w.wake(i * 350);
  assert.equal(w.measure(false, true, true, 8500).ok, false);
  w.reset();
  for (let i = 0; i < 60; i++) {
    w.step(12);
    w.draw(6);
  }
  assert.equal(w.measure(true, true, true, 8800).ok, false);
  assert.equal(runs, 2);
});

test("live placement excludes relays and holds a stalled backup out of reassignment", () => {
  const ids = [2, 3, 4, 5, 6];
  const r = {
    id: 1,
    peers: new Map(ids.map((id) => [id, { online: true, ms: id === 5 ? 42 : 25, viaTurn: id === 4 }])),
    unready: new Set(),
    paths: new Map(ids.map((id) => [id, "direct"])),
    branches: { parent: new Map() },
    pathFor: (id) => (id === 3 ? "relayed" : "direct"),
    reconnecting: () => false,
  };
  const pool = new Candidates(r);
  const d = { layout: { workers: [2, 5, 6], regions: [{}, {}] }, backups: () => [1, 2] };
  const feed = (t) =>
    ids.forEach((id) =>
      pool.observe(d, id, { tick: t, step: 100, ok: true, slow: id === 2 ? 2 : undefined }, t),
    );
  feed(100);
  assert.deepEqual(pool.qualified(100), []);
  feed(1200);
  assert.deepEqual(pool.qualified(1300), [2, 6, 5]);
  assert.equal(pool.trouble(d, 1300), undefined);
  feed(3600);
  assert.equal(pool.trouble(d, 3600), "slow backup");
  assert.deepEqual(pool.qualified(3700), [2, 5]);
  assert.deepEqual(pool.qualified(14000), []);
  feed(35000);
  assert.deepEqual(pool.qualified(35000), [2, 6, 5]);
});

test("a stopped worker can give up only its own assignment", () => {
  const room = new Regions({ id: 1, host: true });
  const deferred = [],
    repairs = [];
  room.phase = "run";
  room.directory = { layout: { workers: [2, 3], regions: [{}, {}] } };
  room.candidates.deferAssignment = (id) => deferred.push(id);
  room.recover = (reason) => repairs.push(reason);
  const report = { op: "trouble", workerStopped: true, id: 3 };
  room.ownerMessage(4, report);
  assert.deepEqual(repairs, []);
  room.ownerMessage(2, report);
  assert.deepEqual(deferred, [2]);
  assert.deepEqual(repairs, ["worker stopped"]);
  room.phase = "freeze";
  room.ownerMessage(3, report);
  assert.deepEqual(deferred, [2]);
});

test("a single qualified peer leaves the first area with the room owner", () => {
  const ids = [2, 3, 4, 5, 6, 7, 8];
  const game = new Game([1, ...ids], 497);
  const root = {
    id: 1,
    code: "8H67KD",
    host: true,
    canOrder: true,
    sharding: true,
    splitAuthority: true,
    authority: {},
    cb: { regions: {}, world: () => game.w },
    unready: new Set(),
    paths: new Map(ids.map((id) => [id, "direct"])),
    peers: new Map(ids.map((id) => [id, { online: true, ms: 23 }])),
    branches: { parent: new Map() },
    pathFor: () => "direct",
    reconnecting: () => false,
  };
  const r = new Regions(root);
  r.enabled = true;
  r.policy.force = true;
  root.broadcast = () => {};
  root.names = { snapshot: () => [] };
  let plan,
    qualified = [2];
  Object.defineProperty(r, "readyPlayers", { get: () => qualified });
  r.newPlan = (layout) => (plan = layout);
  assert.ok(r.start(game.w));
  assert.equal(plan.regions.length, 1);
  assert.equal(plan.workers[0], root.id);
  qualified = [2, 4];
  assert.ok(r.start(game.w));
  assert.equal(plan.regions.length, 2);
  assert.deepEqual(plan.workers.sort(), [2, 4]);
  r.enabled = false;
  assert.equal(r.start(game.w), false);
});

test("a cached latency reading never counts as three independent failures", () => {
  const link = { online: true, ms: 94, measuredAt: 22 };
  let requests = 0;
  const r = {
    id: 1,
    peers: new Map([[2, link]]),
    unready: new Set(),
    paths: new Map([[2, "direct"]]),
    branches: { parent: new Map() },
    pathFor: () => "direct",
    reconnecting: () => false,
    measure: () => requests++,
  };
  const pool = new Candidates(r);
  const d = { layout: { workers: [2, 3], regions: [{}, {}] }, backups: () => [1] };
  const feed = (t) => pool.observe(d, 2, { tick: t, step: 120, ok: true }, t);
  assert.deepEqual(pool.eligible([2], 0), [], "fresh volunteers still need a low delay");
  pool.start(d, 0);
  feed(1);
  feed(2);
  feed(3);
  assert.equal(pool.trouble(d, 3), undefined);
  assert.deepEqual(pool.qualified(4), [2]);
  link.ms = 160;
  feed(5);
  feed(6);
  feed(7);
  assert.ok(requests > 0);
  assert.equal(pool.trouble(d, 7), undefined);
  link.measuredAt++;
  feed(8);
  assert.equal(pool.trouble(d, 8), undefined);
  link.measuredAt++;
  feed(9);
  assert.equal(pool.trouble(d, 9), "slow room link");
  assert.deepEqual(pool.qualified(9), []);
});

test("area links inherit hosted address discovery while limiting TURN to the guest access connection", async (t) => {
  const configs = [],
    received = [],
    signals = [];
  const old = Object.getOwnPropertyDescriptors(globalThis);
  t.after(() => {
    for (const key of ["window", "RTCPeerConnection"]) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  });
  globalThis.window = globalThis;
  globalThis.RTCPeerConnection = class {
    constructor(c) {
      configs.push(c);
    }
    remoteDescription = { sdp: "" };
    iceGatheringState = "complete";
    async createAnswer() {
      return { sdp: "response", type: "answer" };
    }
    async setLocalDescription(local) {
      this.localDescription = local;
    }
    async setRemoteDescription(remote) {
      received.push(remote);
      this.remoteDescription = remote;
    }
    close() {}
  };
  const discover = [{ urls: ["stun:room.example:3478"] }];
  const relay = [{ urls: ["turn:relay.example:3478"], username: "temporary", credential: "test-only" }];
  assert.deepEqual(
    discoveryServers([{ ...relay[0], urls: [...relay[0].urls, ...discover[0].urls] }]),
    discover,
  );
  assert.deepEqual(discoveryServers([]), []);
  const room = new Room(false, "TEST00", {}, {});
  for (const [id, servers, viaTurn] of [
    [1, discover, false],
    [2, relay, true],
  ]) {
    const link = room.makeLink(id, { iceServers: servers }, viaTurn);
    clearTimeout(link.timeout);
  }
  assert.deepEqual(room.discovery, discover);
  const links = new Links(9, {
    signal: (d) => signals.push(d),
    opened() {},
    lost() {
      assert.fail("connection failed");
    },
  });
  t.after(() => links.close());
  links.open({ neighbors: () => [2], layout: { workers: [2, 3] } }, 1, room.discovery, relay);
  assert.deepEqual(configs.at(-1), { iceServers: discover.concat(relay) });
  await Promise.all([links.signal(2, false, "offer"), links.signal(2, false, "duplicate")]);
  assert.deepEqual(received, [{ type: "offer", sdp: "offer" }]);
  assert.deepEqual(signals, [{ to: 2, answer: true, sdp: "response" }]);
  links.prepare({ neighbors: () => [2, 3], layout: { workers: [2, 3, 9] } });
  assert.deepEqual(configs.at(-1), { iceServers: discover });
  links.suspend();
  links.open({ neighbors: () => [2, 3], layout: { workers: [2, 3, 9] } }, 2, room.discovery, relay);
  for (const c of configs.slice(-2)) assert.deepEqual(c, { iceServers: discover });
});

test("a single late backup report cannot trigger an area election", () => {
  const r = {
    id: 1,
    peers: new Map([[2, { online: true, ms: 20 }]]),
    unready: new Set(),
    paths: new Map([[2, "direct"]]),
    branches: { parent: new Map() },
    pathFor: () => "direct",
    reconnecting: () => false,
  };
  const pool = new Candidates(r);
  const d = { layout: { workers: [2, 3, 4], regions: [{}, {}] }, backups: () => [1, 2] };
  const feed = (time, slow = 2, paused = false) =>
    pool.observe(d, 2, { tick: time, ok: true, step: 100, slow }, time, paused);
  feed(100);
  assert.equal(pool.trouble(d, 4500), undefined, "a single report is still one sample 4 seconds later");
  feed(5000);
  feed(6800);
  assert.equal(pool.trouble(d, 8700), undefined, "two reports and an old one from before a gap");
  feed(8750, 2, true);
  feed(10500);
  feed(12300);
  assert.equal(pool.trouble(d, 12400), undefined, "paused clocks start fresh");
  feed(14200);
  assert.equal(pool.trouble(d, 14201), "slow backup");
});

test("incomplete recovery waits once and never guesses which copy was committed", () => {
  const s = new Regions({ id: 1, paths: new Map() });
  s.directory = { layout: { workers: [2, 3, 4], regions: [{}, {}] }, backups: () => [0, 2] };
  s.recovery = {
    round: 3,
    workers: new Set([4]),
    claimed: new Map([
      [0, [{ worker: 0, index: 7 }]],
      [1, [{ worker: 0, index: 2 }]],
    ]),
    chosen: new Map(),
    copies: new Map(),
  };
  let callback,
    failed = false;
  const asks = [];
  s.deadline = (delay, call) => {
    assert.ok(delay > 0);
    callback = call;
  };
  s.post = (id, value) => asks.push([id, value]);
  s.unrecoverable = () => (failed = true);
  s.select();
  assert.equal(failed, false);
  assert.deepEqual(asks, [[4, { op: "freeze", round: 3 }]]);
  assert.equal(s.recovery.chosen.size, 0);
  callback();
  assert.equal(failed, true);
  assert.equal(asks.length, 1);
  assert.equal(s.recovery.chosen.size, 0);
});

test("a silent primary triggers one hint from a real backup, never a viewer vote", () => {
  const requests = [],
    pings = [];
  const root = { leaderId: 1, checkWorker: (id) => pings.push(id) };
  const s = new Regions(root);
  s.phase = "run";
  const d = (s.directory = {
    layout: { workers: [3, 4, 5, 6, 7], regions: [{}, {}] },
    backups: () => [1, 2, 3],
  });
  const link = { up: true, last: 100 };
  s.links = { peers: new Map([[3, link]]) };
  s.post = (id, value) => requests.push([id, value]);
  const rt = { d, copies: new Map([[0, {}]]) };
  s.checkPrimaries(rt, 1099);
  assert.deepEqual(requests, []);
  for (let n = 1100; n <= 3600; n += 600) s.checkPrimaries(rt, n);
  assert.deepEqual(requests, [[1, { op: "quiet", id: 3 }]]);
  link.last = 3700;
  s.checkPrimaries(rt, 3800);
  assert.equal(s.quiet.size, 0);
  for (const id of [3, 7, 13]) s.ownerMessage(id, requests[0][1]);
  s.ownerMessage(4, { op: "quiet", id: 7 });
  assert.deepEqual(pings, []);
  s.ownerMessage(5, requests[0][1]);
  s.paused = true;
  s.ownerMessage(5, requests[0][1]);
  assert.deepEqual(pings, [3]);
});

test("a quiet hint never removes an answering peer or a newer connection", (t) => {
  class TestRoom extends Room {
    connect() {}
    lost(id) {
      removed.push(id);
    }
  }
  const old = globalThis.window;
  const timers = [],
    sent = [],
    removed = [];
  globalThis.window = {
    setTimeout(fn, ms) {
      timers.push(fn);
      assert.ok(ms >= 1000);
    },
  };
  t.after(() => {
    if (old === undefined) delete globalThis.window;
    else globalThis.window = old;
  });
  const room = new TestRoom(true, "TEST", {});
  room.regions.phase = "run";
  const link = {
    online: true,
    lastHeard: Date.now(),
    channel: { readyState: "open", send: (m) => sent.push(m) },
  };
  room.peers.set(7, link);
  room.checkWorker(7);
  assert.deepEqual(sent, []);
  const ask = () => {
    link.lastHeard = Date.now() - 1900;
    room.checkWorker(7);
    room.checkWorker(7);
    assert.deepEqual(sent.splice(0), ["?"]);
    assert.equal(timers.length, 1);
    return timers.shift();
  };
  const answered = ask();
  room.route(7, link, ".");
  answered();
  const replaced = ask();
  const spare = { ...link };
  room.peers.set(7, spare);
  replaced();
  room.peers.set(7, link);
  room.route(7, link, ".");
  const oldEpoch = ask();
  room.regions.epoch++;
  oldEpoch();
  assert.deepEqual(removed, []);
  room.route(7, link, ".");
  ask()();
  assert.deepEqual(removed, [7]);
});

test("an owner leaving during a vote loses its claims and an interrupted copy gets a new round", () => {
  const s = new Regions({ id: 1 });
  s.directory = { layout: { workers: [2, 3, 4, 5] } };
  const inc = (s.recovery = {
    workers: new Set([4, 5]),
    claimed: new Map([
      [
        0,
        [
          { worker: 0, index: 43 },
          { worker: 1, index: 42 },
        ],
      ],
    ]),
    chosen: new Map(),
  });
  let selects = 0;
  s.select = () => selects++;
  s.retireWitness(80);
  s.retireWitness(2);
  assert.deepEqual(inc.claimed.get(0), [{ worker: 1, index: 42 }]);
  s.retireWitness(4);
  assert.equal(selects, 0);
  s.retireWitness(5);
  assert.equal(selects, 1);
  inc.chosen.set(0, 3);
  const reasons = [];
  s.recover = (reason) => reasons.push(reason);
  s.retireWitness(3);
  assert.equal(s.recovery, undefined);
  assert.deepEqual(reasons, ["departure"]);
});

test("a full private camera can drain before resuming without disqualifying the area", () => {
  const links = new Links(3, {});
  const d = { layout: { workers: [3, 4] } };
  for (const id of [1, 2, 4, 5])
    links.peers.set(id, { channel: { bufferedAmount: 0 }, packets: { bytes: 0 }, up: true, remote: 0 });
  const queue = (id, n) => (links.peers.get(id).channel.bufferedAmount = n);
  queue(1, 65536);
  assert.ok(links.busyViewer(1));
  assert.ok(links.writable(d));
  queue(1, 9000);
  assert.ok(links.busyViewer(1));
  assert.ok(!links.busyViewer(2));
  queue(2, 12288);
  assert.ok(!links.writable(d), "multiple saturated viewers indicate upload trouble");
  queue(1, 1400);
  assert.ok(!links.busyViewer(1));
  assert.ok(links.writable(d));
  queue(4, 65536);
  assert.ok(!links.writable(d), "a slow link between owners must still count");
});
