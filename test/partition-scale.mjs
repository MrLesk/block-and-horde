// Offline estimate of the proposed partition boundary. Each isolated fight
// has a leader and two complete copies. No networking, rendering, elections
// or border crossings. Compare area zero with an uninterrupted reference.
import assert from "node:assert/strict";
import { Game, HZ, PULSE, checksum, idle } from "../src/game.ts";
import { markFacingOnly, StepDecoder, StepEncoder } from "../src/wire.ts";

const groups = Number(process.argv[2] ?? 100);
const size = Number(process.argv[3] ?? 100);
const ticks = Number(process.argv[4] ?? 240);
assert.ok(Number.isInteger(groups) && groups > 0 && groups <= 150);
assert.ok(Number.isInteger(size) && size >= 10 && size <= 1100 && groups * size <= 12000);
assert.ok(Number.isInteger(ticks) && ticks >= 90 && ticks <= 300);
const lose = Math.floor(ticks / 3),
  repair = lose + 15;
const received = (g) => g.w.spawning + g.w.zombies.length + g.w.kills;
const quantile = (a, q) => +a.sort((x, y) => x - y)[Math.floor(a.length * q)].toFixed(3);

function commands(ids, tick) {
  const inputs = {};
  for (const id of ids) {
    const angle = (tick + id * 43) * 0.041;
    const d = (Math.floor((tick + id * 13) / 23) + id) % 4;
    inputs[id] = {
      ...idle(),
      slot: PULSE,
      sample: tick,
      fire: 1,
      dx: [1, 0, -1, 0][d],
      dy: [0, 1, 0, -1][d],
      ax: Math.round(220 * Math.cos(angle)),
      ay: Math.round(220 * Math.sin(angle)),
    };
  }
  return inputs;
}

class Area {
  encoder = new StepEncoder();
  bytes = 0;
  moments = [];
  fired = new Set();
  constructor(index) {
    this.ids = Array.from({ length: size }, (_, i) => index * size + i + 1);
    this.copies = [0, 1, 2].map(() => ({
      game: new Game(this.ids, 6731 + index),
      decoder: new StepDecoder(),
    }));
  }
  get owner() {
    return this.copies[0].game;
  }
  advance(tick, drop) {
    if (drop && tick === lose) {
      this.copies.shift();
      this.encoder.reset();
    }
    if (drop && tick === repair) {
      this.copies.push({
        game: new Game([], 0, structuredClone(this.owner.w)),
        decoder: new StepDecoder(),
      });
      this.encoder.reset();
    }
    const inputs = commands(this.ids, tick);
    const game = this.owner,
      skip = tick === 1;
    const start = performance.now();
    markFacingOnly(game.w, inputs);
    game.step(inputs, skip);
    const packet = this.encoder.encode({
      type: "step",
      seq: tick,
      inputs,
      skip,
      hash: tick % 60 === 0 ? checksum(game.w) : undefined,
    });
    if (tick >= 30) this.moments.push(performance.now() - start);
    this.bytes += packet.length;
    for (const e of game.events) if (e.type === "fire") this.fired.add(e.who);
    for (let i = 1; i < this.copies.length; i++) {
      const { decoder, game: copy } = this.copies[i];
      const step = decoder.decode(packet, this.ids[i]);
      assert.equal(step.seq, tick);
      copy.step(step.inputs, step.skip);
      if (step.hash !== undefined) assert.equal(checksum(copy.w), step.hash);
    }
  }
}

// Keep the first area running unchanged as more fights are added. Remove a
// leader from each other area, then rebuild a third copy after half a second.
const reference = new Area(0);
for (let t = 1; t <= ticks; t++) reference.advance(t, false);
const started = performance.now();
const areas = Array.from({ length: groups }, (_, i) => new Area(i));
let quota = 0;
for (let t = 1; t <= ticks; t++) {
  for (const [i, a] of areas.entries()) {
    a.advance(t, i !== 0);
    if (t === 1) quota += received(a.owner);
  }
}
const duration = performance.now() - started;
assert.deepEqual(areas[0].owner.w, reference.owner.w);
assert.equal(areas[0].bytes, reference.bytes);
let accounted = 0,
  kills = 0;
for (const a of areas) {
  assert.equal(a.fired.size, size);
  assert.equal(a.copies.length, 3);
  assert.equal(a.owner.w.tick, ticks);
  assert.equal(a.owner.w.wave, 1);
  for (const peer of a.copies.slice(1)) assert.deepEqual(peer.game.w, a.owner.w);
  accounted += received(a.owner);
  kills += a.owner.w.kills;
}
assert.equal(accounted, quota);
console.log({
  groups,
  fighters: size * groups,
  ticks,
  simulatedSeconds: ticks / HZ,
  elapsedSeconds: +(duration / 1000).toFixed(1),
  quota,
  kills,
  replacements: groups - 1,
  referenceBytes: reference.bytes,
  firstAreaBytes: areas[0].bytes,
  referenceP95ms: quantile(reference.moments, 0.95),
  firstAreaP95ms: quantile(areas[0].moments, 0.95),
  allOwnerP95ms: quantile(
    areas.flatMap((a) => a.moments),
    0.95,
  ),
  maxKBpsPerLink: Math.ceil((Math.max(...areas.map((a) => a.bytes)) * HZ) / ticks / 1000),
});
