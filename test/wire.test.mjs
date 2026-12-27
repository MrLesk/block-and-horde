import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  W,
  H,
  idle,
  checksum,
  UZI,
  BARRICADE,
  SHOTGUN,
  BAZOOKA,
  MINIGUN,
  FLAMETHROWER,
  SNIPER,
  LAUNCHER,
  equipment,
  terrain,
  COLS,
  ACTIVE_LIMIT,
  ROWS,
  grid,
} from "../src/game.ts";
import { StepEncoder, StepDecoder, encodeInput, decodeInput } from "../src/wire.ts";
import { Prediction } from "../src/prediction.ts";

test("input round trips at full movement, aim, slot and sequence precision", () => {
  for (let i = 0; i < 512; i++) {
    const slot = i % (equipment.length + 1);
    const cmd = {
      dx: (i % 3) - 1,
      dy: (Math.floor(i / 3) % 3) - 1,
      ax: i & 1 ? -W : W,
      ay: i & 2 ? H : -H,
      action: (i >> 3) % 4,
      fire: (i >> 5) % 3,
      sample: (65534 + i) & 65535,
      ...(slot < equipment.length ? { slot } : {}),
    };
    const bytes = encodeInput(cmd);
    assert.equal(bytes.length, 8);
    assert.deepEqual(decodeInput(bytes), cmd);
  }
  assert.equal(decodeInput(new Uint8Array(0)), undefined);
  const bytes = encodeInput(idle());
  bytes[3] = 255;
  assert.equal(decodeInput(bytes), undefined);
});
test("binary frames handle holds, one-shot taps, dropped inputs, admission, reset and 16-bit wrap", () => {
  const send = new StepEncoder(),
    read = new StepDecoder();
  const ids = [1, 3, 200, 65537, 999999];
  for (let tick = 65520; tick < 65640; tick++) {
    const frame = {};
    for (const id of ids) {
      if (tick % ((id % 4) + 3) === 0) continue;
      frame[id] = {
        ...idle(),
        ax: id % 2 ? -W : W,
        ay: id % 3 ? H : -H,
        dx: 1,
        fire: 1,
        action: tick % 4,
        slot: tick % equipment.length,
        sample: (tick - 5) & 65535,
      };
    }
    const step = {
      type: "step",
      seq: tick,
      inputs: frame,
      skip: tick % 15 === 0,
      hash: tick % 20 === 0 ? 0xfffffff0 : undefined,
    };
    if (tick % 30 === 0) send.reset();
    const got = read.decode(send.encode(step), 65537);
    assert.equal(got.seq, tick);
    assert.equal(got.ack, frame[65537]?.sample);
    assert.equal(got.skip, step.skip);
    assert.equal(got.hash, step.hash);
    for (const c of Object.values(frame)) delete c.sample;
    assert.deepEqual(got.inputs, frame);
  }
});
test("a missing or malformed delta is not applied and a new baseline recovers", () => {
  const send = new StepEncoder(),
    read = new StepDecoder();
  const next = (seq) => send.encode({ seq, skip: false, inputs: { 3: { ...idle(), sample: seq, dx: 1 } } });
  const first = next(1);
  assert.ok(read.decode(first, 3));
  assert.equal(next(2).length, 6);
  assert.equal(read.decode(next(3), 3), undefined);
  send.reset();
  assert.ok(read.decode(next(4), 3));
  for (let n = 0; n < first.length; n++)
    assert.equal(new StepDecoder().decode(first.subarray(0, n), 3)?.inputs[3], undefined);
});
test("prediction replays only unacknowledged movement and never changes the confirmed world", () => {
  const g = new Game([1, 2]),
    p = g.w.players[1],
    start = p.x,
    pred = new Prediction();
  const initial = checksum(g.w);
  const a = pred.sample(g, p, { ...idle(), dx: 1 }, () => {});
  const b = pred.sample(g, p, { ...idle(), dy: 1 }, () => {});
  assert.equal(pred.player.x, start + 3);
  assert.equal(checksum(g.w), initial);
  g.step({ 2: a });
  pred.reconcile(g, p, a.sample, 10);
  assert.equal(pred.player.x, p.x);
  assert.equal(pred.player.y, p.y + 3);
  g.step({ 2: b });
  pred.reconcile(g, p, b.sample, 42);
  assert.deepEqual(pred.player, p);
  pred.sample(g, p, { ...idle(), slot: 2, ax: 48, action: 1 }, () => {});
  assert.equal(g.w.players[0].barricades, equipment[BARRICADE].capacity);
  pred.reset();
  assert.equal(pred.visual(50), undefined);
});
test("predicted shots show once and cannot spend real ammo, damage a mob or create a projectile", () => {
  for (const slot of [UZI, SHOTGUN, BAZOOKA, MINIGUN, FLAMETHROWER, SNIPER, LAUNCHER]) {
    const g = new Game([1, 2]),
      p = g.w.players[1],
      pred = new Prediction(),
      shown = [];
    g.w.wave = 16;
    g.startWave();
    const original = structuredClone(g.w);
    const c = pred.sample(g, p, { ...idle(), ax: 200, fire: 1, slot }, (e) => shown.push(e));
    assert.deepEqual(g.w, original);
    assert.equal(shown.length, slot === SHOTGUN ? 7 : 1);
    g.step({ 2: c });
    for (const e of g.events.filter((e) => e.type === "fire")) assert.ok(pred.played(e, c.sample));
    assert.equal(pred.played(shown[0], c.sample), false);
  }
});
test("1,100 distinct spawns can start a wave and a spread-out team never blocks all spawns", () => {
  const g = new Game(Array.from({ length: 1100 }, (_, i) => i + 1));
  assert.equal(g.w.players.length, 1100);
  const index = (p) => grid(p.x) + COLS * grid(p.y);
  const cells = new Set(g.w.players.map(index));
  assert.equal(cells.size, 1100);
  for (const i of cells) assert.ok(!terrain[i] && !g.barriers[i]);
  g.step({}, true);
  assert.equal(g.w.zombies.length, ACTIVE_LIMIT);
  assert.equal(new Set(g.w.zombies.map((z) => z.from)).size, ACTIVE_LIMIT);
  for (const z of g.w.zombies) assert.ok(!cells.has(z.x + COLS * z.y));
  for (let t = 0; t < 60; t++) {
    g.step({});
    assert.equal(g.w.spawning + g.w.zombies.length, 1100 * 38);
  }
  assert.equal(g.w.zombies.length, ACTIVE_LIMIT);
  const other = new Game([]);
  for (let y = 4; y < ROWS - 1; y += 8)
    for (let x = 4; x < COLS - 1; x += 8) {
      const i = x + y * COLS;
      if (terrain[i] || other.barriers[i]) continue;
      other.w.players.push({ ...g.w.players[0], id: i, x: x * 12 + 6, y: y * 12 + 6 });
    }
  other.step({}, true);
  assert.ok(other.w.zombies.length > 0);
  for (const z of other.w.zombies) {
    assert.ok(z.x === 1 || z.x === COLS - 2 || z.y === 1 || z.y === ROWS - 2);
    assert.ok(
      other.w.players.every((p) => Math.max(Math.abs(z.x - grid(p.x)), Math.abs(z.y - grid(p.y))) >= 3),
    );
  }
  // Filling the safest edge tiles must not force the next batch closer.
  const waiting = other.w.spawning;
  other.spawnBatch(100);
  assert.equal(other.w.spawning, waiting);
});

test("a private snapshot restores held aim, returning IDs and wrapping acknowledgements without a global reset", () => {
  const writer = new StepEncoder(),
    uninterrupted = new StepDecoder();
  const last = 65535;
  const command = (seq, id) => ({
    ...idle(),
    dx: 1,
    fire: 1,
    ax: (seq % 19) + 32,
    sample: (seq + id) & 65535,
  });
  const send = (seq) => {
    const inputs = { 1: command(seq, 1), 300: command(seq, 300), 851: command(seq, 851) };
    if (seq !== last - 1) inputs[7] = { ...command(seq, 7), facingOnly: true };
    return writer.encode({ seq, skip: false, inputs });
  };
  for (let i = last - 3; i <= last; i++) assert.ok(uninterrupted.decode(send(i), 7));
  const baseline = writer.baseline(last);
  const resumed = new StepDecoder();
  assert.ok(resumed.restore(baseline, last, 7));
  for (const bad of [null, 100, "", "!!!", baseline.slice(1), "A".repeat(90000)])
    assert.equal(new StepDecoder().restore(bad, last, 7), false);
  assert.equal(new StepDecoder().restore(baseline, last - 1, 7), false);
  for (let seq = last + 1; seq < last + 12; seq++) {
    const packet = send(seq);
    assert.ok(!(packet[1] & 2));
    const actual = resumed.decode(packet, 7);
    assert.equal(actual.ack, (seq + 7) & 65535);
    assert.deepEqual(actual, uninterrupted.decode(packet, 7));
  }
  writer.reset();
  assert.equal(writer.baseline(2), undefined);
});
