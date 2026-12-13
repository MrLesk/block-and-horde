import { Game, HZ, MINIGUN, SHOTGUN, PULSE, checksum } from "../src/game.ts";
import { StepEncoder, StepDecoder, markFacingOnly } from "../src/wire.ts";
import assert from "node:assert/strict";

const total = Number(process.argv[2] || 1000),
  ticks = Number(process.argv[3] || 450);
const ids = Array.from({ length: total }, (_, i) => i + 1);
const q = (samples, p) =>
  Math.round(samples.sort((a, b) => a - b)[Math.floor(p * samples.length)] * 100) / 100;
for (const profile of ["normal", "auto", "rapid", "spread"]) {
  const started = performance.now(),
    g = new Game(ids, 8327);
  const admit = performance.now() - started;
  assert.equal(g.w.players.length, total);
  g.w.wave = 19;
  g.startWave();
  const copy = new Game([], 0, structuredClone(g.w));
  const encode = new StepEncoder(),
    decode = new StepDecoder();
  const steps = [],
    costs = [],
    packets = [],
    replicas = [];
  let shots = 0,
    live = 0,
    bytes = 0;
  for (let n = 0; n < ticks; n++) {
    const inputs = {};
    const slot = profile === "spread" ? SHOTGUN : profile === "rapid" ? MINIGUN : PULSE;
    for (let i = 0; i < total; i++) {
      const id = i + 1,
        d = (Math.floor((n + id * 13) / 23) + id) % 4,
        angle = (n + id * 43) * 0.041;
      inputs[id] = {
        slot,
        dx: [1, 0, -1, 0][d],
        dy: [0, 1, 0, -1][d],
        ax: Math.round(220 * Math.cos(angle)),
        ay: Math.round(220 * Math.sin(angle)),
        fire: profile === "auto" ? 2 : 1,
        action: 0,
        vertical: false,
        sample: n & 65535,
      };
      // Keep pressure constant for worst-case profiling. Both copies get the
      // same replenishment. No test hooks are needed in the game bundle.
      for (const player of [g.w.players[i], copy.w.players[i]]) {
        player.inv = 90;
        player.ammo = 60;
        player.belt = 180;
        player.shells = 20;
      }
    }
    const start = performance.now();
    markFacingOnly(g.w, inputs);
    g.step(inputs);
    const stepDone = performance.now();
    const data = encode.encode({
      type: "step",
      seq: g.w.tick,
      inputs,
      skip: false,
      hash: n % 60 ? undefined : checksum(g.w),
    });
    const sent = performance.now();
    const msg = decode.decode(data, total);
    copy.step(msg.inputs);
    const end = performance.now();
    if (n % 60 === 0) assert.equal(checksum(copy.w), msg.hash);
    shots += g.events.filter((e) => e.type === "fire" && !e.pellet).length;
    live = Math.max(live, g.w.zombies.length);
    if (n >= Math.min(60, ticks / 3)) {
      steps.push(stepDone - start);
      costs.push(sent - start);
      packets.push(data.length);
      replicas.push(end - sent);
      bytes += data.length;
    }
  }
  assert.equal(checksum(copy.w), checksum(g.w));
  console.log({
    profile,
    players: total,
    admitMs: Math.round(admit),
    ticks,
    live,
    shots,
    kills: g.w.kills,
    stepP50: q(steps, 0.5),
    stepP95: q(steps, 0.95),
    hostP99: q(costs, 0.99),
    guestP99: q(replicas, 0.99),
    maxStep: q(steps, 0.999),
    packetP95: q(packets, 0.95),
    kBpsPerLink: Math.round((bytes * HZ) / steps.length / 1000),
  });
}
