import { test } from "node:test";
import assert from "node:assert/strict";
import { Room } from "../src/room.ts";
import { Game, idle } from "../src/game.ts";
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

test("a plus at the start of the final snapshot piece reaches both direct and forwarded guests", () => {
  class TestRoom extends Room {
    connect() {}
  }
  // A mid-wave snapshot once started its last piece with a '+' from
  // real controls. The receiver misread that as another continuation.
  const roster = Array.from({ length: 98 }, (_, i) => i + 2);
  const game = new Game(roster, 1);
  game.w.wave = 1;
  game.startWave();
  const host = new TestRoom(true, "TEST22", {});
  host.id = 2;
  for (let i = 0; i < 20; i++) {
    const inputs = Object.fromEntries(
      roster.map((id) => [
        id,
        { ...idle(), ax: ((id * 325 + i) % 502) - 251, ay: ((432 * id) % 501) - 250, dx: 1, sample: i + 1 },
      ]),
    );
    game.step(inputs);
    host.encoder.encode({ type: "step", seq: game.w.tick, inputs, skip: false });
  }
  const msg = {
    type: "state",
    world: game.w,
    roster,
    paused: false,
    paths: roster.map((id) => [id, "direct"]),
    names: [],
  };
  // Align a real plus with a piece boundary using legal JSON whitespace.
  // Changes to the world schema should not change which case is tested.
  const encode = host.encode.bind(host);
  host.encode = (message) => {
    const json = encode(message),
      at = json.lastIndexOf("+");
    assert.ok(at > 0 && json.length - at < 12000);
    return " ".repeat((12000 - (at % 12000)) % 12000) + json;
  };
  const link = (send) => ({
    online: true,
    partial: "",
    channel: { readyState: "open", bufferedAmount: 0, send },
  });
  for (const forwarded of [true, false]) {
    const received = [];
    const player = new TestRoom(false, "TEST22", { packet: (_, m) => received.push(m) });
    player.id = 4;
    const upstream = link(() => {});
    player.peers.set(1, upstream);
    const deliver = (data) => player.route(1, upstream, data);
    const helper = new TestRoom(false, "TEST22", {});
    helper.id = 3;
    const down = link(deliver),
      back = link(() => {});
    if (forwarded) {
      helper.peers.set(4, down);
      helper.peers.set(1, back);
      host.branches.assign(4, 3);
      host.peers.set(
        3,
        link((data) => helper.route(1, back, data)),
      );
    } else {
      host.branches.release(4);
      host.peers.delete(3);
      host.peers.set(4, down);
    }
    host.send(4, msg);
    assert.equal(received.length, 1, "the guest should get a complete state");
    assert.equal(upstream.partial, "");
    if (forwarded) assert.equal(down.forwarding, true);
    assert.deepEqual(received[0].world, game.w);
  }
});
