import { test } from "node:test";
import assert from "node:assert/strict";
import { Repairs } from "../src/repairs.ts";
import { Room } from "../src/room.ts";
import { Game } from "../src/game.ts";

function timers(t) {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  globalThis.window = globalThis;
  t.after(() => delete globalThis.window);
  return (ms) => {
    now += ms;
    t.mock.timers.tick(ms);
  };
}

test("duplicate requests slow down, a busy link waits, and the final request gets a fresh copy", (t) => {
  const advance = timers(t);
  const served = [];
  let busy = true;
  const queue = new Repairs((id) => {
    if (id === 3 && busy) return "busy";
    served.push(id);
    return "sent";
  });
  const repeat = (id) => {
    for (let i = 0; i < 1000; i++) queue.request(id);
  };
  repeat(2);
  repeat(3);
  assert.deepEqual(served, [2]);
  advance(900);
  assert.deepEqual(served, [2]);
  busy = false;
  advance(100);
  assert.deepEqual(served, [2, 2, 3]);
  repeat(2);
  advance(1999);
  assert.deepEqual(served, [2, 2, 3]);
  advance(1);
  assert.deepEqual(served, [2, 2, 3, 2]);
  repeat(2);
  queue.forget(2);
  advance(8000);
  assert.equal(served.length, 4);
  queue.clear();
});

test("many simultaneous repairs share a bounded budget without starving a later arrival", (t) => {
  const advance = timers(t);
  const served = [];
  const queue = new Repairs((id) => {
    served.push(id);
    return "sent";
  });
  for (let id = 1; id <= 100; id++) queue.request(id);
  assert.equal(served.length, 4);
  for (let i = 1; i <= 24; i++) {
    advance(16);
    assert.equal(served.length, 4 * (i + 1));
  }
  assert.equal(new Set(served).size, 100);
});

test("a deferred private copy is rebuilt at the latest tick when the helper drains", (t) => {
  const advance = timers(t);
  const world = new Game([1, 2, 3], 133).w;
  const replies = [];
  const channel = {
    bufferedAmount: 150000,
    readyState: "open",
    send(data) {
      replies.push(data);
    },
  };
  class Host extends Room {
    connect() {}
  }
  const host = new Host(true, "TEST", {
    packet(id, msg) {
      assert.equal(msg.type, "sync");
      snapshot(id);
    },
  });
  const snapshot = (id) => host.send(id, { type: "state", world, roster: [1, 2, 3], paused: false });
  host.paths.set(2, "direct");
  host.paths.set(3, "direct");
  host.peers.set(2, { online: true, channel });
  host.branches.assign(3, 2);
  snapshot(3);
  advance(200);
  assert.equal(replies.length, 0);
  world.tick = 9;
  channel.bufferedAmount = 0;
  advance(100);
  assert.equal(replies.length, 1);
  assert.match(replies[0], /^@3:/);
  assert.equal(JSON.parse(replies[0].slice(3)).world.tick, 9);
});

test("a deferred link that wakes during another repair burst is rescheduled", (t) => {
  const advance = timers(t);
  const served = [];
  const queue = new Repairs((id) => {
    served.push(id);
    return "sent";
  });
  queue.request(9, true);
  advance(95);
  for (let id = 1; id <= 4; id++) queue.request(id);
  advance(5);
  assert.deepEqual(served, [1, 2, 3, 4]);
  advance(11);
  assert.deepEqual(served, [1, 2, 3, 4, 9]);
});

test("a failed send on an open helper link does not interrupt the next recipient or evict its players", async (t) => {
  timers(t);
  const restarts = [],
    frames = [];
  class Host extends Room {
    connect() {}
    relaySignal(message) {
      if (message.type === "restart") restarts.push(message.id);
    }
  }
  const room = new Host(true, "TEST22", {
    leave() {
      assert.fail("transport error removed a player");
    },
  });
  room.socket = { readyState: WebSocket.OPEN };
  room.ready = true;
  const peer = (send) => ({
    online: true,
    pc: { close() {} },
    channel: { bufferedAmount: 0, readyState: "open", send },
  });
  room.peers.set(
    2,
    peer(() => {
      throw new Error("transport closed before notification");
    }),
  );
  room.peers.set(
    3,
    peer((data) => frames.push(data)),
  );
  for (const id of [2, 3, 4]) room.paths.set(id, "direct");
  room.branches.assign(4, 2);
  for (const seq of [1, 2]) room.broadcast({ type: "step", seq, inputs: {}, skip: false });
  assert.equal(frames.length, 2);
  assert.deepEqual(restarts, []);
  await Promise.resolve();
  assert.deepEqual(restarts.sort(), [2, 4]);
  assert.deepEqual([...room.paths.keys()], [2, 3, 4]);
  assert.deepEqual([...room.peers.keys()], [3]);
  assert.equal(room.branches.parent.size, 0);
});
