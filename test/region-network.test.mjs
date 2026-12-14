import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { instrument } from "./rtc.mjs";

// Exercise the very same function injected into every browser, with
// deterministic time and two separate data channels in a single page.
function driver({ jitter = 0, stall = 0 } = {}) {
  let now = 0,
    id = 0;
  const timers = new Map();
  class Channel {
    readyState = "open";
    bufferedAmount = 0;
    sent = [];
    send(data) {
      this.sent.push([data[0], now]);
    }
  }
  class Socket {
    send() {}
  }
  const page = {
    RTCDataChannel: Channel,
    WebSocket: Socket,
    window: {},
    performance: { now: () => now },
    setTimeout(run, delay) {
      timers.set(++id, { run, at: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
  };
  runInNewContext(`(${instrument.toString()})`, page)({ audio: true, rtt: 40, jitter, stall });
  return {
    a: new Channel(),
    b: new Channel(),
    c: new Channel(),
    stats: page.window.bytes,
    timers,
    tick(t) {
      now = t;
      for (const [id, { at, run }] of timers)
        if (at <= now) {
          timers.delete(id);
          run();
        }
    },
  };
}

test("a delayed link never blocks unrelated sends or lets a later packet pass it", () => {
  const { a, b, c, stats, timers, tick } = driver({ stall: 95 });
  a.send(Uint8Array.of(1));
  tick(19);
  assert.deepEqual(a.sent, []);
  tick(20);
  assert.deepEqual(a.sent, [[1, 20]]);
  tick(2200);
  a.send(Uint8Array.of(2));
  tick(2201);
  a.send(Uint8Array.of(3));
  b.send(Uint8Array.of(4));
  c.send(Uint8Array.of(5));
  c.readyState = "closed";
  assert.equal(timers.size, 1);
  tick(2221);
  assert.deepEqual(b.sent, [[4, 2221]]);
  assert.deepEqual(c.sent, []);
  assert.equal(a.sent.length, 1);
  tick(2315);
  assert.deepEqual(a.sent, [
    [1, 20],
    [2, 2315],
    [3, 2315],
  ]);
  assert.equal(stats.delayed, 1);
  assert.equal(stats.injected, 4);
  assert.equal(timers.size, 0);
});

test("jitter preserves every reliable message within the requested delay range", () => {
  const { a, b, stats, timers, tick } = driver({ jitter: 10 });
  for (let n = 0; n < 200; n++) {
    tick(n);
    a.send(Uint8Array.of(n));
    b.send(Uint8Array.of(n));
    assert.equal(timers.size, 1);
  }
  for (let n = 200; n <= 230; n++) tick(n);
  assert.equal(stats.injected, 400);
  for (const p of [a, b])
    for (const [i, [msg, time]] of p.sent.entries()) {
      assert.equal(i, msg);
      assert.ok(time - i >= 10 && time - i <= 30);
    }
  assert.equal(timers.size, 0);
});

test("the delay driver counts late sends against their scheduled time", () => {
  const { a, b, tick, stats } = driver();
  a.send(Uint8Array.of(1));
  b.send(Uint8Array.of(2));
  tick(27);
  assert.equal(stats.late[7], 2);
  a.send(Uint8Array.of(3));
  tick(303);
  assert.equal(stats.late[250], 1);
  assert.equal(
    stats.late.reduce((a, b) => a + b),
    stats.injected,
  );
});
