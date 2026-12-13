import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, checkpointHash, idle } from "../src/game.ts";
import { PAIR, PAIR_THRESHOLD, StepDecoder, StepEncoder, pairForLinks, pairSteps } from "../src/wire.ts";
import { Room } from "../src/room.ts";
import { RecentSteps, catchUp } from "../src/recovery.ts";

test("a helper delivers the changed acknowledgement to its child, all other links share a shorter step", () => {
  const parents = new Map([[4, 2]]);
  const encoder = new StepEncoder();
  const decoders = [2, 3, 4, 5].map((id) => ({ id, via: parents.get(id) ?? id, decoder: new StepDecoder() }));
  for (let seq = 1; seq <= 5; seq++) {
    const inputs = {};
    for (const { id } of decoders)
      inputs[id] = { ...idle(), dx: 1, sample: seq + +(seq >= 2 && id === 4) + +(seq >= 4 && id === 3) };
    const packets = encoder.packets({ seq, inputs, skip: false }, parents);
    for (const { id, via, decoder } of decoders) {
      const step = decoder.decode(packets.forLink(via), id);
      assert.equal(step.ack, inputs[id].sample);
      assert.equal(step.inputs[4].dx, 1);
      assert.equal(Object.keys(step.inputs).length, 4);
    }
    if (seq === 2 || seq === 4) {
      const affected = seq === 2 ? 2 : 3;
      assert.equal(packets.forLink(affected).length, 9);
      assert.equal(packets.common.length, 6);
      assert.equal(packets.forLink(5), packets.common);
    } else for (const { via } of decoders) assert.equal(packets.forLink(via), packets.common);
  }
});

test("every routed stream preserves all controls and its own reply across resets, wrap, new players and expiry", () => {
  const send = new StepEncoder(),
    original = new StepEncoder();
  const parents = new Map([
    [128, 2],
    [65537, 2],
    [999999, 19],
  ]);
  const ids = [2, 3, 11, 19, 62, 128, 334, 65537, 999999, 0x7fffffff];
  const peers = ids.map((id) => ({ id, standard: new StepDecoder(), local: new StepDecoder() }));
  let compact = 0,
    standard = 0;
  for (let seq = 65430; seq < 65660; seq++) {
    const inputs = {};
    for (const id of ids) {
      if ((seq + id) % 17 === 0) continue;
      const varied = (seq + id) % 11 === 0;
      inputs[id] = {
        ...idle(),
        sample: (seq - 7 + Math.floor((seq + id) / 13)) & 65535,
        dx: varied ? -1 : 0,
        slot: Math.floor((id + seq) / 7) % 10,
        ax: (seq + id) % 512,
        ay: (seq % 22) - 10,
        action: varied ? 1 : 0,
        fire: varied ? 0 : 1,
        facingOnly: !varied && seq % 3 === 0,
      };
    }
    if (seq % 41 === 0) {
      send.reset();
      original.reset();
    }
    if (seq % 20 === 0) parents.set(128, parents.get(128) === 2 ? 3 : 2);
    const step = { seq, inputs, skip: seq % 59 === 0, hash: seq % 5 === 0 ? 0xf0000081 : undefined };
    const full = original.encode(step);
    const packets = send.packets(step, parents);
    for (const { id, standard: reference, local } of peers) {
      const packet = packets.forLink(parents.get(id) ?? id);
      const expected = reference.decode(full, id),
        received = local.decode(packet, id);
      assert.deepEqual(received, expected);
      assert.equal(received.ack, inputs[id]?.sample);
      assert.ok(packet.length <= full.length);
      compact += packet.length;
      standard += full.length;
    }
  }
  assert.ok(compact < standard);
});

test("pairing two steps selects both halves correctly and reuses identical batches", () => {
  const step = (seq, changed) => {
    const inputs = {};
    for (const id of [2, 3, 4, 5, 6]) inputs[id] = { ...idle(), sample: seq + +changed.includes(id) };
    return { seq, inputs, skip: false };
  };
  const encoder = new StepEncoder(),
    parents = new Map();
  encoder.packets(step(1, []), parents);
  const a = encoder.packets(step(2, [2, 3]), parents);
  const b = encoder.packets(step(3, [2, 4]), parents);
  const batch = pairForLinks(a, b);
  for (const id of [2, 3, 4, 5, 6]) assert.deepEqual(batch(id), pairSteps(a.forLink(id), b.forLink(id)));
  assert.equal(new Set([2, 3, 4, 5, 6].map(batch)).size, 4);
  assert.equal(batch(5), batch(6));
});

test("the room sends shorter frames where possible and flushes both versions before a pause or join", () => {
  class LocalRoom extends Room {
    connect() {}
  }
  const host = new LocalRoom(true, "TEST", {});
  const helper = [],
    other = [];
  for (const [id, out] of [
    [2, helper],
    [3, other],
  ]) {
    host.peers.set(id, {
      online: true,
      channel: {
        readyState: "open",
        bufferedAmount: 0,
        send(data) {
          out.push(data);
        },
      },
    });
  }
  assert.ok(host.branches.assign(4, 2));
  const send = (seq, offset) =>
    host.broadcast({
      type: "step",
      seq,
      skip: false,
      inputs: {
        2: { ...idle(), sample: seq },
        3: { ...idle(), sample: seq },
        4: { ...idle(), sample: seq + offset },
      },
    });
  send(1, 0);
  send(2, 1);
  assert.equal(helper[0], other[0]);
  assert.equal(helper[1].length, 9);
  assert.equal(other[1].length, 6);
  for (let id = 2; id < 2 + PAIR_THRESHOLD; id++) host.paths.set(id, "direct");
  send(3, 1);
  assert.equal(helper.length, 2);
  send(4, 2);
  assert.equal(helper[2][0], PAIR);
  assert.equal(helper[2].length, other[2].length + 3);
  send(5, 3);
  host.broadcast({ type: "pause", value: true });
  assert.equal(helper[3].length, 9);
  assert.equal(other[3].length, 6);
  assert.equal(JSON.parse(other[4]).type, "pause");
  send(6, 4);
  host.send(3, {
    type: "state",
    roster: [1, 2, 3, 4],
    paused: true,
    world: { ...new Game([1, 2, 3, 4], 321).w, tick: 6 },
  });
  assert.equal(helper[5].length, 9);
  assert.equal(other[5].length, 6);
  host.paths.clear();
  send(7, 5);
  const { baseline } = JSON.parse(other[6]);
  const leaf = new StepDecoder(),
    repaired = new StepDecoder();
  assert.ok(leaf.restore(baseline, 6, 4));
  assert.ok(repaired.restore(baseline, 6, 3));
  assert.equal(helper[6].length, 9);
  assert.equal(other[7].length, 6);
  assert.equal(leaf.decode(helper[6], 4).ack, 12);
  assert.equal(repaired.decode(other[7], 3).ack, 7);
});

test("recovery can replay another branch's history when the replacement received a shorter packet", () => {
  const encoder = new StepEncoder(),
    parents = new Map();
  const decoder = new StepDecoder(),
    recent = new RecentSteps();
  const members = [1, 2, 3, 4];
  const game = new Game(members, 312);
  let before;
  for (let seq = 1; seq <= 18; seq++) {
    const inputs = {
      2: { ...idle(), dx: 1, sample: seq },
      3: { ...idle(), dy: -1, sample: seq + Math.floor(seq / 2) },
      4: { ...idle(), dx: seq % 2 ? 1 : -1, sample: seq },
    };
    const packets = encoder.packets({ seq, inputs, skip: seq === 1 }, parents);
    recent.remember(seq, packets.forLink(2));
    if (seq <= 10) decoder.decode(packets.forLink(3), 3);
    if (seq === 12) assert.notEqual(packets.forLink(2), packets.forLink(3));
    game.step(inputs, seq === 1);
    if (seq === 10) before = structuredClone(game.w);
  }
  game.leave(1);
  const proof = { tick: 18, hash: checkpointHash(game.w), recent: recent.encode(18) };
  assert.deepEqual(catchUp(before, members.slice(1), proof, decoder, 3), game.w);
});

test("large groups get only their section of a busy confirmation stream, including paired and repaired steps", () => {
  const ordinary = new StepEncoder(),
    encoder = new StepEncoder();
  const routes = new Map(),
    clients = [];
  // Twenty direct links, each with sixteen children, including IDs above 16 bits.
  for (let i = 0; i < 340; i++) {
    const via = (i % 20) + 2,
      id = i < 20 ? via : 0x10000 + i;
    if (id !== via) routes.set(id, via);
    clients.push({ id, via, decoder: new StepDecoder(), sample: 65532 });
  }
  let prior;
  for (let seq = 1; seq <= 9; seq++) {
    const inputs = {};
    for (const p of clients) {
      if (p.id === 65536 + 28 && seq === 3) continue;
      // Keep one group steady. Other links have different corrections on
      // each half of a pair, including a full group on the second step.
      if (p.via === 21 || (seq > 2 && (seq + p.id) % 3)) p.sample = (p.sample + 1) & 65535;
      inputs[p.id] = { ...idle(), sample: p.sample, dx: seq % 2, ax: p.id % 277 };
    }
    const step = { type: "step", seq, skip: false, inputs, hash: seq % 2 ? 0x80808080 : undefined };
    const packet = encoder.packets(step, routes);
    const full = ordinary.encode(step);
    const pair = prior && pairForLinks(prior, packet);
    for (const p of clients) {
      const bytes = packet.forLink(p.via);
      assert.ok(bytes.length <= full.length);
      if (seq === 2 && p.via !== 21) {
        assert.equal(bytes.length, packet.common.length + 6 * 17 + 1);
        assert.equal(bytes.at(-1), 17);
      }
      if (p.via === 21) assert.equal(bytes, packet.common);
      if (pair) assert.deepEqual(pair(p.via), pairSteps(prior.forLink(p.via), bytes));
      const decoded = p.decoder.decode(bytes, p.id);
      assert.equal(decoded.seq, seq);
      assert.equal(decoded.hash, step.hash);
      assert.equal(decoded.ack, inputs[p.id]?.sample);
      if (p.id === 2) {
        const reference = new StepDecoder();
        assert.ok(reference.restore(encoder.baseline(seq), seq, p.id));
        assert.deepEqual(reference.frame, decoded.inputs);
      }
      if (seq === 4 && p.id % 3 === 0) {
        p.decoder = new StepDecoder();
        assert.ok(p.decoder.restore(encoder.baseline(seq), seq, p.id));
      }
    }
    prior = packet;
  }
});

test("a truncated, duplicate or unassigned confirmation cannot be applied", () => {
  const encoder = new StepEncoder(),
    inputs = {},
    parents = new Map([[3, 2]]);
  for (let id = 2; id < 300; id++) inputs[id] = { ...idle(), sample: 8 };
  const first = encoder.encode({ type: "step", seq: 1, inputs, skip: false });
  const second = encoder.packets({ type: "step", seq: 2, inputs, skip: false }, parents).forLink(2);
  assert.equal(second.at(-1), 2);
  const start = second.length - 13;
  for (const breakFrame of [
    (b) => (b[b.length - 1] = 0),
    (b) => (b[b.length - 1] = 99),
    (b) => (b[start + 6] = 2),
    (b) => (b[start + 3] = 255),
    (b) => (b[1] |= 2),
  ]) {
    const decoder = new StepDecoder();
    assert.ok(decoder.decode(first, 2));
    const b = second.slice();
    breakFrame(b);
    assert.equal(decoder.decode(b, 2), undefined);
  }
});
