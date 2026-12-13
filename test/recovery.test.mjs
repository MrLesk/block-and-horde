import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, BARRICADE, PULSE, idle, checksum, checkpointHash } from "../src/game.ts";
import { StepEncoder, StepDecoder } from "../src/wire.ts";
import { catchUp, RecentSteps, Rewind } from "../src/recovery.ts";

function battle(gap) {
  const first = new Game([1, 2, 3], 512);
  const previous = new Game([1, 2, 3], 512);
  const encoder = new StepEncoder(),
    decoder = new StepDecoder(),
    recent = new RecentSteps();
  for (let seq = 1; seq <= 64; seq++) {
    const inputs = {
      1: { ...idle(), fire: 2, slot: PULSE, sample: seq },
      2: { ...idle(), dx: -1, sample: seq },
      3: { ...idle(), dy: 1, sample: seq },
    };
    if (seq === 59) inputs[2] = { ...idle(), slot: BARRICADE, action: 1, ax: 48, vertical: true };
    first.step(inputs, seq === 1);
    const packet = encoder.encode({
      type: "step",
      seq,
      inputs,
      skip: seq === 1,
      hash: seq === 60 ? checksum(first.w) : undefined,
    });
    recent.remember(seq, packet);
    if (seq <= 64 - gap) {
      const step = decoder.decode(packet, 2);
      previous.step(step.inputs, step.skip);
    }
  }
  first.leave(1);
  return {
    w: previous.w,
    decoder,
    expected: first.w,
    proof: { tick: 64, hash: checkpointHash(first.w), recent: recent.encode(64) },
  };
}
test("a stale survivor can replay up to 12 ordered updates before removing the old leader", () => {
  for (const gap of [0, 1, 5, 12]) {
    const { w, decoder, expected, proof } = battle(gap);
    const snapshot = structuredClone(w);
    assert.deepEqual(catchUp(w, [2, 3], proof, decoder, 2), expected);
    assert.deepEqual(w, snapshot);
  }
});
test("stale, damaged and incomplete histories fall back to a full repair", () => {
  for (const gap of [13, 30]) {
    const { w, decoder, proof } = battle(gap);
    assert.equal(catchUp(w, [2, 3], proof, decoder, 2), undefined);
  }
  for (const corrupt of [
    ({ proof }) => proof.recent.pop(),
    ({ proof }) => {
      proof.recent[10] = "%@";
    },
    ({ proof }) => {
      proof.recent[8] = "A".repeat(90000);
    },
    ({ w }) => {
      w.wood += 100;
    },
    ({ proof }) => {
      proof.hash ^= 1;
    },
  ]) {
    const scenario = battle(8);
    corrupt(scenario);
    assert.equal(catchUp(scenario.w, [2, 3], scenario.proof, scenario.decoder, 2), undefined);
  }
});
test("rewinding a pickup after the host leaves restores the crate and the original boost timer", () => {
  const game = new Game([1, 2, 3]);
  const w = game.w;
  const p = w.players[1];
  w.tick = 100;
  w.wave = 1;
  w.intermission = 0;
  w.spawning = 1;
  w.countdown = 500;
  w.lastDrop = 94;
  w.crates.push({ x: p.x + 12, y: p.y, end: 454 });
  p.rapid = 15;
  const rewind = new Rewind();
  rewind.remember(w, new StepDecoder(), 2);
  const replacement = new Game([], 0, JSON.parse(JSON.stringify(w)));
  replacement.leave(1);
  const proof = { tick: w.tick, hash: checkpointHash(replacement.w) };
  const frame = { 2: { ...idle(), dx: 1 } };
  game.step(frame);
  assert.equal(w.crates.length, 0);
  assert.ok(p.rapid > 15);
  const restored = rewind.restore(w, [2, 3], proof, 2);
  assert.deepEqual(restored, replacement.w);
  for (const edit of [
    (w) => w.crates[0].end--,
    (w) => w.crates[0].x++,
    (w) => w.lastDrop++,
    (w) => w.players[0].rapid--,
  ]) {
    const changed = structuredClone(restored);
    edit(changed);
    assert.notEqual(checkpointHash(changed), proof.hash);
  }
  const resumed = new Game([], 0, restored);
  resumed.step(frame);
  game.leave(1);
  assert.deepEqual(resumed.w, game.w);
});

test("history is bounded by bytes and resets across discontinuities", () => {
  const recent = new RecentSteps();
  for (let i = 1; i <= 8; i++) recent.remember(i, new Uint8Array(12000));
  assert.equal(recent.encode(8).length, 3);
  recent.remember(12, new Uint8Array([0]));
  assert.equal(recent.encode(12).length, 1);
  assert.equal(recent.encode(10), undefined);
  recent.clear();
  assert.equal(recent.encode(12), undefined);
});

test("replay includes late arrivals at the right tick, including one missing from the final roster", () => {
  const game = new Game([1, 2, 3], 13);
  const recent = new RecentSteps(),
    enc = new StepEncoder(),
    dec = new StepDecoder();
  const advance = () => {
    const inputs = { 2: { ...idle(), dx: 1, sample: game.w.tick + 1 } };
    game.step(inputs, game.w.tick === 0);
    const step = enc.encode({
      type: "step",
      seq: game.w.tick,
      skip: game.w.tick === 1,
      inputs,
      hash: checksum(game.w),
    });
    recent.remember(game.w.tick, step);
    return step;
  };
  dec.decode(advance(), 2);
  const atOne = structuredClone(game.w);
  const add = (id) => {
    assert.ok(game.addPlayer(id));
    recent.joined(game.w.tick, id);
  };
  add(4);
  advance();
  const atTwo = structuredClone(game.w);
  add(5);
  game.leave(1);
  game.leave(5);
  const proof = {
    tick: 2,
    hash: checkpointHash(game.w),
    recent: recent.encode(2),
    arrivals: recent.arrivals(2),
  };
  const roster = [2, 3, 4];
  assert.deepEqual(proof.arrivals, [
    [1, 4],
    [2, 5],
  ]);
  assert.equal(catchUp(atTwo, roster, { ...proof, arrivals: [] }, undefined, 2), undefined);
  assert.deepEqual(catchUp(atTwo, roster, proof, undefined, 2), game.w);
  assert.deepEqual(catchUp(atOne, roster, proof, dec, 2), game.w);
  assert.equal(atOne.players.length, 3);
  assert.equal(atTwo.peak, 4);
  for (const arrivals of [
    null,
    2,
    [
      [2, 5],
      [1, 4],
    ],
    [[2, -1]],
    [[2, Number.MAX_SAFE_INTEGER]],
    new Array(129).fill([2, 5]),
  ]) {
    assert.equal(catchUp(atTwo, roster, { ...proof, arrivals }, undefined, 2), undefined);
  }
  recent.clear();
  assert.equal(recent.arrivals(2), undefined);
});
