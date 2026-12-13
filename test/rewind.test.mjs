import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, BARRICADE, PULSE, idle, checksum, checkpointHash } from "../src/game.ts";
import { StepEncoder, StepDecoder } from "../src/wire.ts";
import { RecentSteps, Rewind } from "../src/recovery.ts";

function ahead(lead, own, size = 4) {
  const members = Array.from({ length: size }, (_, i) => i + 1);
  const local = new Game(members, 312);
  const encoder = new StepEncoder(),
    decoder = new StepDecoder(),
    recent = new RecentSteps();
  const saved = new Rewind();
  let expected, proof;
  for (let seq = 1; seq <= 64 + lead; seq++) {
    const inputs = {
      1: { ...idle(), fire: 2, slot: PULSE, sample: seq },
      2: { ...idle(), dx: seq % 2 ? -1 : 0, sample: seq },
      3: { ...idle(), dy: seq < 60 ? 1 : -1, sample: seq },
      4: { ...idle(), fire: seq < 62 ? 0 : 1, ax: (17 * seq) % 101, ay: 12, sample: seq },
    };
    if (seq === 59) inputs[2] = { ...idle(), slot: BARRICADE, action: 1, ax: 48, vertical: true };
    const packet = encoder.encode({ type: "step", seq, inputs, skip: seq === 1 });
    const step = decoder.decode(packet, own);
    local.step(step.inputs, step.skip);
    recent.remember(seq, packet);
    saved.remember(local.w, decoder, own);
    if (seq === 64) {
      const replacement = new Game([], 0, structuredClone(local.w));
      replacement.leave(1);
      expected = replacement.w;
      proof = { tick: seq, hash: checkpointHash(expected), recent: recent.encode(seq) };
    }
  }
  return { saved, w: local.w, expected, proof, roster: members.slice(1) };
}

test("a survivor ahead by up to 12 steps locally reproduces the exact elected state for every save offset", () => {
  for (let own = 2; own < 14; own++) {
    for (const lead of [1, 2, 6, 11, 12]) {
      const { saved, w, expected, proof, roster } = ahead(lead, own, 13);
      const frozen = structuredClone(w);
      assert.deepEqual(saved.restore(w, roster, proof, own), expected);
      assert.deepEqual(w, frozen);
    }
  }
});

test("rewind respects the time limit, clear boundaries, roster, proof and replay bytes", () => {
  for (const [lead, invalidate] of [
    [13, () => {}],
    [2, (s) => s.saved.clear()],
    [2, (s) => (s.proof.hash ^= 1)],
    [2, (s) => s.proof.recent.pop()],
    [2, (s) => (s.proof.recent = [])],
    [2, (s) => s.roster.pop()],
  ]) {
    const s = ahead(lead, 2);
    const before = checksum(s.w);
    invalidate(s);
    assert.equal(s.saved.restore(s.w, s.roster, s.proof, 2), undefined);
    assert.equal(checksum(s.w), before);
  }
  // With two players, the sole survivor never needs a private repair.
  const s = ahead(2, 2, 2);
  assert.equal(s.saved.restore(s.w, s.roster, s.proof, 2), undefined);
});
