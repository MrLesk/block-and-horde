import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  idle,
  HZ,
  UZI,
  SHOTGUN,
  MINIGUN,
  FLAMETHROWER,
  SNIPER,
  LAUNCHER,
  BAZOOKA,
  checksum,
  checkpointHash,
  resumeCheckpoint,
} from "../src/game.ts";
import { Motion } from "../src/motion.ts";
import { Prediction } from "../src/prediction.ts";
import { InputBuffer } from "../src/input-buffer.ts";
import { Branches, CHILDREN, GROUP_INPUT } from "../src/fanout.ts";
import { PAIR, encodeInput, pairSteps, StepEncoder, StepDecoder, markFacingOnly } from "../src/wire.ts";

test("a compact handoff accepts only matching copies after removing leavers", () => {
  const replica = new Game([1, 2, 3], 342);
  replica.step({}, true);
  for (let i = 0; i < 80; i++) replica.step({ 2: { ...idle(), dx: 1, fire: 1 } });
  const original = structuredClone(replica.w);
  const owner = new Game([], 0, structuredClone(original));
  owner.leave(1);
  const target = { tick: owner.w.tick, hash: checkpointHash(owner.w) };
  assert.deepEqual(resumeCheckpoint(replica.w, [2, 3], target), owner.w);
  assert.equal(resumeCheckpoint(replica.w, [2], target), undefined);
  assert.equal(resumeCheckpoint(undefined, [2, 3], target), undefined);
  assert.equal(resumeCheckpoint(replica.w, [2, 3], { ...target, tick: 83 }), undefined);
  assert.deepEqual(replica.w, original);
  replica.w.walls[0].pressure++;
  assert.equal(resumeCheckpoint(replica.w, [2, 3], target), undefined);
  replica.w.walls[0].pressure--;
  replica.w.players[1].barricades--;
  assert.equal(resumeCheckpoint(replica.w, [2, 3], target), undefined);
});

test("buffered taps survive bursts, actions fire once and missing input expires", () => {
  const stream = new InputBuffer();
  const tap = { ...idle(), fire: 1, slot: 1, ax: 210, sample: 65535 };
  stream.push(tap, 10);
  stream.push({ ...idle(), sample: 0 }, 10);
  stream.push({ ...tap }, 10);
  stream.push({ ...tap, sample: 0 }, 10);
  assert.deepEqual(stream.take(10), tap);
  assert.equal(stream.take(11).fire, 0);
  assert.equal(stream.take(12).sample, 0);
  stream.push({ ...idle(), sample: 1, action: 3, ay: 145 }, 13);
  assert.equal(stream.take(13).action, 3);
  assert.equal(stream.take(14).action, 0);
  assert.equal(stream.take(14 + HZ / 2), undefined);
  stream.push({ ...tap }, 32);
  for (let i = 0; i < 6; i++) stream.push({ ...idle(), sample: i }, 32);
  assert.equal(stream.take(32).ax, 210);
  assert.equal(stream.take(33).fire, 0);
  assert.equal(stream.take(34).sample, 5);
});

test("a gap after a bazooka release repeats movement but never the shot", () => {
  const queue = new InputBuffer();
  const release = { ...idle(), dx: 1, fire: 1, slot: BAZOOKA, ay: -384 };
  queue.push(release, 0);
  assert.deepEqual(queue.take(0), release);
  for (let tick = 1; tick <= HZ / 2; tick++) assert.deepEqual(queue.take(tick), { ...release, fire: 0 });
  queue.push(release, 16);
  assert.deepEqual(queue.take(16), release);
});

test("a persistent input backlog drains without repeating or skipping button changes", () => {
  const c = (i, update = {}) => ({ ...idle(), dx: 1, fire: 1, slot: 1, ax: 40 + i, sample: i, ...update });
  const queue = new InputBuffer();
  queue.push(c(0), 0);
  queue.push(c(1), 0);
  for (let n = 0; n < HZ; n++) {
    queue.push(c(n + 2), n);
    const result = queue.take(n);
    assert.deepEqual(result, c(n + Math.floor((n + 1) / (HZ / 2))));
  }
  // The next input should take effect immediately instead of waiting
  // behind the two extra samples from the original burst.
  queue.push(c(32, { dx: -1 }), 30);
  assert.equal(queue.take(30).dx, -1);
  for (const change of [
    { dx: 0 },
    { dy: 1 },
    { fire: 0 },
    { fire: 2 },
    { action: 1 },
    { slot: 0 },
    { action: 2 },
  ]) {
    const s = new InputBuffer();
    s.push(c(0), 0);
    for (let i = 0; i < HZ / 2 - 1; i++) {
      s.push(c(i + 1), i);
      assert.equal(s.take(i).sample, i);
    }
    const tap = c(HZ / 2, change);
    s.push(tap, HZ / 2 - 1);
    assert.equal(s.take(HZ / 2 - 1).sample, HZ / 2 - 1);
    s.push(c(HZ / 2 + 1), HZ / 2);
    assert.deepEqual(s.take(HZ / 2), tap);
  }
});

test("a gap after trimming keeps one spare input until delivery settles", () => {
  for (const extra of [1, 2]) {
    const q = new InputBuffer();
    const c = (sample) => ({ ...idle(), dx: 1, fire: 1, slot: 1, sample });
    const gap = HZ / 2;
    q.push(c(0), 0);
    for (let t = 0; t < gap; t++) {
      q.push(c(t + 1), t);
      assert.equal(q.take(t).sample, t === gap - 1 ? gap : t);
    }
    // The gap forces the coordinator to repeat the last command just
    // after catching up. Keep one spare but allow a second to drain.
    assert.equal(q.take(gap).sample, gap);
    for (let i = 1; i <= extra; i++) q.push(c(gap + i), gap + 1);
    const catchUp = gap + 2 * HZ + HZ / 2 - 1;
    for (let t = gap + 1; t <= catchUp + 5; t++) {
      q.push(c(t + extra), t);
      const drained = Number(extra === 2 && t >= gap + HZ / 2) + Number(t >= catchUp);
      assert.equal(q.take(t).sample, t + drained, "step " + t);
    }
  }
});

test("repeated packet bursts keep the jitter buffer until the connection settles", () => {
  const q = new InputBuffer();
  const input = (sample) => ({ ...idle(), dx: 1, sample });
  let next = 0;
  for (let i = 0; i < 5; i++) q.push(input(next++), 0);
  for (let t = 0; t < 4 * HZ; t++) {
    if (t) q.push(input(next++), t);
    if (t === 2 * HZ) q.push(input(next++), t); // a second overflow
    assert.equal(q.take(t).sample, next - 3, "lost the reserve at step " + t);
  }
  for (let t = 4 * HZ; t < 5 * HZ; t++) {
    q.push(input(next++), t);
    const remaining = 2 - Math.floor((t - 4 * HZ + 1) / (HZ / 2));
    assert.equal(q.take(t).sample, next - 1 - remaining);
  }
});

test("prediction holds at a bounded distance during a stall, then recovers", () => {
  const g = new Game([1, 2]),
    p = g.w.players[1],
    prediction = new Prediction();
  let end, hold;
  for (let n = 0; n < 40; n++) {
    end = prediction.sample(g, p, { ...idle(), dx: 1 }, () => {});
    if (n === 14) hold = prediction.player.x;
    if (n >= 15) assert.equal(prediction.player.x, hold);
  }
  assert.ok(hold > p.x && hold <= p.x + 45);
  prediction.reconcile(g, p, end.sample, 1500);
  assert.equal(prediction.visual(1600).x, p.x);
  prediction.sample(g, p, { ...idle(), dx: 1 }, () => {});
  assert.equal(prediction.player.x, p.x + 3);
});

test("paired updates retain both steps, including a one-frame click and its release", () => {
  const sender = new StepEncoder(),
    reader = new StepDecoder();
  const one = sender.encode({ seq: 1, inputs: { 3: { ...idle(), fire: 1, sample: 65535 } }, skip: true });
  const two = sender.encode({
    seq: 2,
    inputs: { 3: { ...idle(), fire: 0, sample: 0 } },
    skip: false,
    hash: 131,
  });
  const bytes = pairSteps(one, two);
  assert.equal(bytes[0], PAIR);
  const split = 3 + new DataView(bytes.buffer).getUint16(1, true);
  const pressed = reader.decode(bytes.subarray(3, split), 3);
  assert.ok(pressed.skip && pressed.inputs[3].fire === 1);
  assert.equal(pressed.ack, 65535);
  const released = reader.decode(bytes.subarray(split), 3);
  assert.equal(released.inputs[3].fire, 0);
  assert.equal(released.ack, 0);
  assert.equal(released.hash, 131);
});

test("the co-op camera moves on display frames and never leads its predicted player", () => {
  for (const fps of [60, 120, 144]) {
    const motion = new Motion();
    const player = { id: 2, x: 120, y: 180 };
    let last = motion.follow(player, 0).x;
    for (let frame = 0; frame < fps; frame++) {
      player.x = 120 + 3 * (1 + Math.floor((frame * HZ) / fps));
      const drawn = motion.follow(player, 1000 / fps);
      assert.ok(last < drawn.x && drawn.x <= player.x);
      assert.ok(drawn.x - last <= 2, "no three-pixel jumps during steady movement");
      assert.equal(drawn.y, player.y);
      last = drawn.x;
    }
    assert.equal(motion.follow(player, 1000 / HZ).x, player.x, "stop against a wall");
    const other = { ...player, id: 3, x: player.x - 6 };
    assert.deepEqual(motion.follow(other, 8), other, "no smoothing between teammates");
    motion.reset();
    assert.deepEqual(motion.follow(player, 8), player, "new match");
  }
});

test("a late save keeps known motion playing, then holds until a new update", () => {
  const motion = new Motion();
  const p = { id: 2, x: 60, y: 30 };
  motion.capture(29, [{ ...p, x: 57 }]);
  let t = motion.advance(30, 2, 0, 0, true, false);
  for (let n = 1; n <= 8; n++) {
    const next = motion.advance(30, 2, (n * 1000) / 60, n / 2, true, false);
    assert.ok(next > t && next - t < 0.6, "no frozen animation during a 133 ms gap");
    assert.ok(motion.position(0, p).x <= p.x, "no invented player position");
    t = next;
  }
  for (let n = 9; n <= 24; n++) t = motion.advance(30, 2, (n * 1000) / 60, n / 2, true, false);
  assert.ok(t < 35, "a disconnected camera cannot run forever");
  assert.equal(motion.advance(30, 2, 420, 13, true, false), t);
  assert.equal(motion.advance(30, 2, 450, 13, true, true), 31);
});

test("a teammate stays in motion through a repeated delay and catches up on a steady link", () => {
  const motion = new Motion();
  const p = { id: 2, x: 0, y: 0 };
  let tick = 0,
    last = 0;
  for (let frame = 0; frame <= 600; frame++) {
    // Drop three views together, then repeat two seconds later.
    const late = (frame > 60 && frame < 68) || (frame > 180 && frame < 188);
    if (frame % 2 === 0 && !late) {
      motion.capture(tick, [p]);
      tick = frame / 2;
      p.x = tick * 3;
    }
    motion.advance(tick, 2, (frame * 1000) / 60, frame / 2 - tick, true, false);
    const x = motion.position(0, p).x;
    assert.ok(x >= last && x <= p.x);
    if (frame >= 180 && frame <= 188) assert.ok(x > last && x - last < 2);
    last = x;
  }
  assert.ok(p.x - last < 5, "extra buffering should go away after a delay");
});

test("remote positions progress smoothly with two-step packets and do not blend different players", () => {
  const motion = new Motion();
  const p = { x: 0, y: 0, id: 9 };
  let tick = 0,
    last = 0;
  for (let n = 0; n < 120; n++) {
    if (n % 4 === 0) {
      for (let i = 0; i < 2; i++) {
        motion.capture(tick++, [p]);
        p.x += 3;
      }
    }
    motion.advance(tick, 1000, (n * 1000) / 60, (n % 4) / 2, true, false);
    const x = motion.position(0, p).x;
    assert.ok(x >= last && x <= p.x);
    if (n > 8) assert.ok(x - last > 1.1 && x - last < 1.9);
    last = x;
  }
  const replacement = { id: 10, x: 250, y: 200 };
  assert.deepEqual(motion.position(0, replacement), replacement);
  motion.advance(tick, 1000, 3000, 0, true, true);
  assert.deepEqual(motion.position(0, p), p);
  motion.reset();
  motion.advance(tick, 1000, 4000, 0, true, false);
  assert.deepEqual(motion.position(0, p), p);
});

test("a helper has bounded capacity and can only send inputs for its own children", () => {
  const branches = new Branches();
  const peers = new Map([
    [2, { online: true, ms: 20 }],
    [3, { online: true, ms: 4, viaTurn: true }],
    [4, { online: false, ms: 5 }],
  ]);
  assert.equal(branches.choose(peers), 2);
  assert.ok(branches.assign(6, 2));
  assert.ok(!branches.assign(6, 3));
  assert.ok(!branches.assign(7, 6));
  assert.ok(branches.assign(7, 3));
  const packet = new Uint8Array(1 + 12 * 3),
    v = new DataView(packet.buffer);
  packet[0] = GROUP_INPUT;
  for (const [i, id] of [1, 6, 7].entries()) {
    v.setUint32(i * 12 + 1, id, true);
    packet.set(encodeInput({ ...idle(), sample: 12 + i }), i * 12 + 5);
  }
  const received = [];
  const deliver = (id, c) => received.push([id, c.sample]);
  branches.inputs(2, packet, deliver);
  branches.inputs(2, packet.subarray(0, packet.length - 1), deliver);
  branches.inputs(3, packet, deliver);
  assert.deepEqual(received, [
    [6, 13],
    [7, 14],
  ]);
  for (let i = 1; i < CHILDREN; i++) assert.ok(branches.assign(20 + i, 2));
  assert.ok(!branches.assign(99, 2));
  assert.equal(branches.choose(peers), 3);
  assert.equal(branches.takeChildren(2).length, CHILDREN);
  branches.inputs(2, packet, deliver);
  assert.equal(received.length, 2);
  assert.equal(branches.parent.get(7), 3);
});

test("the last rapid-fire tick sends full aim even with two steps left on cooldown", () => {
  const game = new Game();
  const [p] = game.w.players;
  p.cool = 2;
  const inputs = { 1: { ...idle(), ax: 40, ay: 120, fire: 1 } };
  markFacingOnly(game.w, inputs);
  assert.equal(inputs[1].facingOnly, true);
  p.rapid = 1;
  markFacingOnly(game.w, inputs);
  assert.equal(inputs[1].facingOnly, false);
  p.cool = 3;
  markFacingOnly(game.w, inputs);
  assert.equal(inputs[1].facingOnly, true);
});

test("indexed combat and compressed aiming agree with a full search in a crowded match", () => {
  const ref = new Game(
    Array.from({ length: 110 }, (_, i) => i + 1),
    6317,
  );
  ref.w.wave = 19;
  ref.startWave();
  // Let the fastest zombies cross the map before comparing the two aim paths.
  for (let t = 0; t < 11 * HZ; t++) ref.step({});
  const game = new Game([], 0, structuredClone(ref.w));
  ref.indexCombat = () => {};
  const encoder = new StepEncoder(),
    decoder = new StepDecoder();
  const guns = [UZI, SHOTGUN, BAZOOKA, MINIGUN, FLAMETHROWER, SNIPER, LAUNCHER];
  for (let tick = 1; tick <= 135; tick++) {
    const frame = {};
    for (const p of ref.w.players) {
      const id = p.id,
        angle = (id * 31 + tick) * 0.14;
      frame[id] = {
        ...idle(),
        slot: guns[id % guns.length],
        dx: ((id + tick) % 3) - 1,
        dy: ((id * 2 + tick) % 3) - 1,
        ax: Math.round(Math.cos(angle) * 280),
        ay: Math.round(Math.sin(angle) * 280),
        fire: id % 5 ? 1 : 2,
        action: (id + tick) % 101 === 0 ? 3 : 0,
        sample: tick & 65535,
      };
    }
    markFacingOnly(ref.w, frame);
    const packet = encoder.encode({ seq: tick, inputs: frame, skip: false });
    ref.step(frame);
    game.step(decoder.decode(packet, 1).inputs);
    assert.equal(checksum(game.w), checksum(ref.w), "world diverged at step " + tick);
  }
  assert.deepEqual(game.w, ref.w);
  assert.ok(game.w.kills > 0);
});

test("an admission racing host departure can be reproduced without mutating the old copy", () => {
  const peer = new Game([1, 2, 3], 79);
  for (let n = 0; n < 28; n++) peer.step({}, n === 0);
  const old = structuredClone(peer.w);
  const coordinator = new Game([], 0, structuredClone(old));
  assert.ok(coordinator.addPlayer(4));
  coordinator.leave(1);
  const checkpoint = { tick: coordinator.w.tick, hash: checkpointHash(coordinator.w) };
  assert.deepEqual(resumeCheckpoint(peer.w, [2, 3, 4], checkpoint), coordinator.w);
  assert.deepEqual(peer.w, old);
  coordinator.w.players.at(-1).ammo--;
  assert.equal(
    resumeCheckpoint(peer.w, [2, 3, 4], { ...checkpoint, hash: checkpointHash(coordinator.w) }),
    undefined,
  );
  assert.deepEqual(peer.w, old);
});
