import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../src/room.ts";
import { idle } from "../src/game.ts";
import { CHILDREN, DIRECT_LINKS, MAX_PLAYERS } from "../src/session.ts";
import { StepEncoder, StepDecoder, MAX_STEP_BYTES, pairSteps } from "../src/wire.ts";

class Host extends Room {
  rejected = [];
  connect() {}
  async offer(id) {
    this.peers.set(id, {
      online: false,
      pc: { close() {} },
      channel: { readyState: "open", send() {}, bufferedAmount: 0 },
    });
  }
  relaySignal(msg) {
    if (msg.type === "full") this.rejected.push(msg.id);
  }
  accept(id) {
    this.peers.get(id).online = true;
    this.connected(id, "direct");
  }
}

test("a failed opening link drains queued arrivals and a full tree refuses overflow", async () => {
  const host = new Host(true, "TEST", { join() {}, leave() {} });
  for (let id = 2; id <= 2000; id++) await host.signal({ type: "hello", id });
  assert.equal(host.peers.size, DIRECT_LINKS);
  assert.ok(host.admissions.size > 0);
  host.drop(2);
  assert.ok(host.peers.has(DIRECT_LINKS + 2));
  for (const id of host.peers.keys()) host.accept(id);
  assert.equal(host.admissions.size, 0);
  assert.equal(host.peers.size, DIRECT_LINKS);
  assert.equal(host.branches.parent.size, DIRECT_LINKS * CHILDREN);
  assert.equal(host.rejected.length, 2000 - MAX_PLAYERS - 1);
  assert.equal(new Set(host.rejected).size, host.rejected.length);
});

test("the offline same-browser fallback admits only its direct links", async () => {
  const host = new Host(true, "TEST", { join() {}, leave() {} });
  host.local = true;
  host.directLimit = 2;
  for (const id of [2, 3, 4]) await host.signal({ type: "hello", id });
  assert.equal(host.peers.size, 2);
  assert.equal(host.branches.parent.size, 0);
  assert.deepEqual(host.rejected, [4]);
});

test("even two complete frames of widely spaced IDs fit at the admission limit", () => {
  const enc = new StepEncoder(),
    inputs = {};
  for (let i = 1; i <= MAX_PLAYERS; i++)
    inputs[i * 2_000_000] = { ...idle(), sample: i, dx: 1, fire: 1, ax: i % 900 };
  const frame = enc.encode({ type: "step", seq: 7, inputs, skip: false, hash: 44 });
  assert.ok(pairSteps(frame, frame).length < MAX_STEP_BYTES);
  const own = MAX_PLAYERS * 2_000_000;
  assert.ok(new StepDecoder().restore(enc.baseline(7), 7, own));
  assert.throws(() => pairSteps(new Uint8Array(MAX_STEP_BYTES), frame), RangeError);
});

test("a damaged roster is rejected before the game or display names use it", () => {
  class Guest extends Room {
    connect() {}
    failure(reason) {
      this.reason = reason;
    }
  }
  for (const roster of [
    null,
    {},
    [],
    [1, 1],
    [1, "2"],
    [1, 0],
    [1, -2],
    [1, 0x100000000],
    Array.from({ length: MAX_PLAYERS + 1 }, (_, i) => i + 1),
  ]) {
    const guest = new Guest(false, "TEST22", {
      packet() {
        assert.fail("invalid roster delivered");
      },
    });
    guest.incoming(
      1,
      { partial: "" },
      JSON.stringify({ type: "state", roster, paused: false, startSeed: 41 }),
    );
    assert.equal(guest.reason, "network");
  }
});
