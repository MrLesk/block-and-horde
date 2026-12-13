// Run with Node 24 from the project root using node docs/examples/one-crate.mjs
// This uses real game code in memory. It skips WebRTC and the room election.
import assert from "node:assert/strict";
import { Game, S, CX, CY, coord, idle, checkpointHash, CRATE_TICKS } from "../../src/game.ts";
import { Prediction } from "../../src/prediction.ts";
import { InputBuffer } from "../../src/input-buffer.ts";
import { StepDecoder, StepEncoder, decodeInput, encodeInput } from "../../src/wire.ts";
import { RecentSteps, Rewind, catchUp } from "../../src/recovery.ts";

function run(roster, arrivals) {
  // Give both guests the same health and put them one cell from the crate.
  const host = new Game(roster, 37);
  const center = coord(CX),
    y = coord(CY);
  Object.assign(host.w, { tick: 100, wave: 1, intermission: 0, spawning: 1, countdown: 200, lastDrop: 95 });
  host.w.crates.push({ x: center, y, end: 95 + CRATE_TICKS });
  for (const p of host.w.players) {
    p.x = center + (p.id === 2 ? -S : p.id === 3 ? S : 0);
    p.y = y + (p.id === 1 ? 2 * S : 0);
    p.health = 52;
  }
  const before = structuredClone(host.w);
  const guests = arrivals.map((id) => {
    const game = new Game([], 0, structuredClone(before));
    const decoder = new StepDecoder(),
      rewind = new Rewind();
    rewind.remember(game.w, decoder, id);
    const prediction = new Prediction();
    const me = game.w.players.find((p) => p.id === id);
    const move = { ...idle(), dx: id === 2 ? 1 : -1 };
    const sample = prediction.sample(game, me, move, () => {});
    assert.ok(Math.abs(prediction.player.x - center) < S);
    assert.deepEqual(game.w, before, "a preview must leave the pickup alone");
    const bytes = encodeInput(sample);
    assert.equal(bytes.length, 8);
    return { id, game, decoder, rewind, prediction, bytes };
  });

  // Both messages reach the coordinator before step 101.
  const queues = new Map();
  for (const { id, bytes } of guests) {
    const queue = new InputBuffer();
    queue.push(decodeInput(bytes), host.w.tick);
    queues.set(id, queue);
  }
  const inputs = { 1: idle() };
  for (const [id, queue] of queues) inputs[id] = queue.take(host.w.tick);
  host.step(inputs);
  const packet = new StepEncoder().encode({ type: "step", seq: 101, inputs, skip: false });
  const history = new RecentSteps();
  history.remember(101, packet);
  for (const { id, game, decoder, prediction } of guests) {
    const step = decoder.decode(packet, id);
    game.step(step.inputs, step.skip);
    prediction.reconcile(
      game,
      game.w.players.find((p) => p.id === id),
      step.ack,
      1000,
    );
    assert.deepEqual(game.w, host.w);
    assert.deepEqual(
      game.events.filter((e) => e.type === "pickup").map((e) => e.who),
      [roster[1]],
    );
  }
  assert.equal(host.w.crates.length, 0);
  assert.deepEqual(
    host.w.players.map((p) => p.health),
    [52, 77, 52],
  );

  // Compare two possible recovery points after player 1 leaves.
  const remaining = roster.slice(1);
  const early = new Game([], 0, structuredClone(before));
  early.leave(1);
  host.leave(1);
  const earlyCheck = { tick: 100, hash: checkpointHash(early.w) };
  const lateCheck = { tick: 101, hash: checkpointHash(host.w), recent: history.encode(101) };
  const [ahead, behind] = guests;
  const restored = ahead.rewind.restore(ahead.game.w, remaining, earlyCheck, ahead.id);
  assert.deepEqual(restored, early.w, "rewinding must put the crate and original health back");
  const caughtUp = catchUp(before, remaining, lateCheck, new StepDecoder(), behind.id);
  assert.deepEqual(caughtUp, host.w, "catching up must award the crate exactly once");
  // Explicitly repeat the same moves. Real players could choose different ones.
  const retry = new Game([], 0, restored);
  retry.step({ 2: inputs[2], 3: inputs[3] });
  assert.deepEqual(retry.w, caughtUp);
  console.log(
    `Players ${roster.join(" ")} | arrivals ${arrivals.join(" ")} | winner ${roster[1]} | recovery OK`,
  );
}

for (const roster of [
  [1, 2, 3],
  [1, 3, 2],
]) {
  run(roster, [2, 3]);
  run(roster, [3, 2]);
}
