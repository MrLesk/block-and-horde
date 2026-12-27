// Make a deterministic tape of the binary messages needed by one real
// Runtime. Every peer plays in the recorder. Only the chosen owner runs in
// the timed replay, without multiplexing 100 games onto the same CPU.
import assert from "node:assert/strict";
import { checksum } from "../../src/game.ts";
import { OWNER_LIMIT } from "../../src/regions/policy.ts";
import { Lab } from "../region-lab.mjs";

export function record(players, layout, wave, ticks = 180) {
  const lab = new Lab(players, layout, { wave, regions: players <= OWNER_LIMIT ? 1 : undefined });
  const owners = lab.owners;
  // Count actual move decisions during recording. The busiest uploader
  // can be an area that never has a single zombie.
  const decisions = owners.map(() => 0);
  for (const { sector, worker } of owners) {
    const decide = sector.zombieAction.bind(sector);
    sector.zombieAction = (z, tick, turret) => {
      decisions[worker]++;
      return decide(z, tick, turret);
    };
  }
  const opening = owners.map((p) => structuredClone(p.sector.copy));
  const batches = [lab.queues.get(1)];
  let peak = 0;
  for (let n = 0; n < ticks; n++) {
    lab.play();
    peak = Math.max(peak, lab.audit().living);
    batches.push(lab.queues.get(n + 2) ?? []);
  }
  lab.verifyBackups();
  const bytes = (p) => p.stats.receivedBytes + p.stats.sentBytes;
  const most = (cost) => owners.slice().sort((a, b) => cost(b) - cost(a) || a.id - b.id)[0];
  const cpu = most((p) => decisions[p.worker]);
  assert.ok(decisions[cpu.worker] > 0);
  return function choose(selection) {
    const peer = selection === "bytes" ? most(bytes) : cpu;
    const { id, worker } = peer;
    const encode = (packets, key, other) =>
      packets.filter((p) => p[key] === id).map((p) => [p[other], Buffer.from(p.data).toString("base64")]);
    const inputs = batches.slice(0, ticks).map((rows) => encode(rows, "to", "from"));
    const outputs = batches.map((rows) => encode(rows, "from", "to"));
    const { steps, frames, sentBytes, receivedBytes } = peer.stats;
    assert.equal(steps, ticks);
    assert.ok(sentBytes && receivedBytes && frames);
    const meta = {
      players,
      layout,
      wave,
      selection,
      decisions: decisions[worker],
      areas: owners.length,
      peak,
      worker,
      id,
      steps,
      frames,
      sentBytes,
      receivedBytes,
      outputs: outputs.reduce((n, a) => n + a.length, 0),
      hash: checksum(peer.sector.w),
    };
    return { meta, plan: lab.layout, opening: opening[worker], inputs, outputs };
  };
}

// Keep the expensive 1,000-player recordings optional. Their layouts,
// wave and durations follow the two version 9 scaling tests in docs/regions.md.
export function fixtures(large = false) {
  const recordings = large
    ? [
        ["largeSplit", 1000, "split", 1, 180],
        ["largeCrowd", 1000, "crowd", 1, 120, "largeTraffic"],
      ]
    : [
        ["team", 20, "split", 12, 180],
        ["split", 100, "split", 1, 180],
        ["crowd", 100, "crowd", 12, 180, "traffic"],
      ];
  const names = large ? [] : ["routes", "horde"];
  const captures = {},
    tapes = {};
  for (const [key, players, layout, wave, ticks, traffic] of recordings) {
    console.log("Recording", players, "players in", layout, "for", ticks, "steps");
    names.push(key);
    const pick = record(players, layout, wave, ticks);
    if (traffic) {
      names.push(traffic);
      const control = pick("bytes");
      captures[traffic] = control.meta;
      tapes[traffic] = JSON.stringify(control);
      console.log(traffic, "owner", control.meta.id, control.meta.decisions, "decisions");
    }
    const tape = pick("decisions");
    captures[key] = tape.meta;
    tapes[key] = JSON.stringify(tape);
    console.log(
      key,
      players,
      "players, owner",
      tape.meta.id,
      tape.meta.decisions,
      "decisions, checking",
      tape.meta.outputs,
      "outgoing packets",
    );
  }
  return { names, captures, tapes };
}
