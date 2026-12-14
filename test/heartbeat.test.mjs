import { test } from "node:test";
import assert from "node:assert/strict";
import { Heartbeat } from "../src/heartbeat.ts";
import { PULSE, LEASE_MS, FENCE_MS, PULSE_INTERVAL } from "../src/session.ts";

function fixture(t) {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  let check;
  globalThis.window = {
    setInterval: (fn) => {
      check = fn;
      return 0;
    },
  };
  t.after(() => delete globalThis.window);
  const sent = [];
  const socket = {
    readyState: WebSocket.OPEN,
    send: (packet) => sent.push(packet),
    close() {
      this.readyState = WebSocket.CLOSED;
    },
  };
  const beat = new Heartbeat();
  const advance = (ms, runTimer = true) => {
    now += ms;
    if (runTimer) check();
  };
  return { beat, advance, sent, socket };
}

test("a delayed reply from before a long sleep cannot authorize a second game", (t) => {
  const { beat, advance, sent, socket } = fixture(t);
  const start = Date.now();
  beat.attach(socket, true, start, () => {});
  assert.deepEqual(sent, [PULSE]);
  beat.acknowledge();
  advance(PULSE_INTERVAL);
  assert.equal(sent.length, 2);
  // A reply already in the browser's event queue wakes it before any timer.
  advance(FENCE_MS + 100, false);
  assert.equal(beat.valid, false);
  beat.acknowledge();
  assert.equal(beat.valid, false);
  advance(1);
  assert.equal(beat.valid, false);
  beat.acknowledge();
  assert.equal(beat.valid, true);
});

test("a coordinator loses authority before the service may replace it", (t) => {
  const { beat, advance, sent, socket } = fixture(t);
  const start = Date.now();
  beat.attach(socket, true, start, () => {});
  advance(LEASE_MS - 1);
  assert.equal(beat.valid, true);
  advance(1);
  assert.equal(beat.valid, false);
  assert.ok(Date.now() < start + FENCE_MS);
  assert.equal(socket.readyState, WebSocket.CLOSED);
  assert.deepEqual(sent, [PULSE]);
  beat.acknowledge();
  assert.equal(beat.valid, false);
});

test("guests monitor WebRTC without a signaling socket and bound failure reports", (t) => {
  const { beat, advance, sent } = fixture(t);
  let reports = 0;
  let checks = 0;
  beat.attach(
    undefined,
    false,
    Date.now(),
    () => reports++,
    () => checks++,
  );
  for (let i = 0; i < 40; i++) {
    advance(PULSE_INTERVAL);
    beat.seen();
  }
  assert.deepEqual(sent, []);
  assert.ok(checks >= 40);
  assert.equal(reports, 0);
  advance(FENCE_MS + 1);
  assert.equal(reports, 1);
  advance(1000);
  assert.equal(reports, 1);
  advance(3000);
  assert.equal(reports, 2);
  beat.seen();
  advance(5000);
  assert.equal(reports, 2);
});
