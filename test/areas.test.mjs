// Executable design experiment only. Fixed groups of three in memory, with
// synchronous message delivery chosen by the test. No production networking
// or durable consensus is implied. Each replica runs the actual game rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, BARRICADE, equipment, UZI, idle, coord } from "../src/game.ts";

const capacity = equipment[BARRICADE].capacity;

class Copy {
  term = 0;
  vote = null;
  log = [];
  applied = 0;
  sent = new Map();
  received = new Set();
  acknowledged = new Set();
  constructor(id, seed) {
    this.id = id;
    this.game = new Game([1, 2], seed);
  }
  ballot(candidate, term) {
    if (term < this.term) return false;
    if (term > this.term) {
      this.term = term;
      this.vote = null;
    }
    if (this.vote && this.vote !== candidate.id) return false;
    const theirs = candidate.log.at(-1)?.term ?? 0;
    const ours = this.log.at(-1)?.term ?? 0;
    if (theirs < ours || (theirs === ours && candidate.log.length < this.log.length)) return false;
    this.vote = candidate.id;
    return true;
  }
  accept(leader, term, log) {
    if (term !== this.term || leader !== this.vote || log.length < this.applied) return false;
    // The test can copy the entire short log. A real link would transfer
    // only the missing suffix after the last common checkpoint.
    for (let i = 0; i < this.applied; i++) if (log[i]?.term !== this.log[i].term) return false;
    this.log = structuredClone(log);
    return true;
  }
  commit(index) {
    assert.ok(index <= this.log.length);
    while (this.applied < index) {
      const { inputs, skip, debit, credit, ack } = this.log[this.applied++];
      if (debit) {
        if (this.sent.has(debit.id)) continue;
        if (this.game.w.players[0].barricades < debit.amount) continue;
        this.game.w.players[0].barricades -= debit.amount;
        this.sent.set(debit.id, debit);
      } else if (credit) {
        if (this.received.has(credit.id)) continue;
        this.received.add(credit.id);
        this.game.w.players[0].barricades += credit.amount;
      } else if (ack) {
        if (this.sent.has(ack)) this.acknowledged.add(ack);
      } else {
        this.game.step(inputs, skip);
      }
    }
  }
}

function election(candidate, term, voters) {
  const support = new Set(voters.filter((p) => p.ballot(candidate, term)).map((p) => p.id));
  if (support.size < 2) return;
  return (entry, recipients, notify = recipients) => {
    const log = [...candidate.log, { ...entry, term }];
    const copies = new Set(recipients.filter((p) => p.accept(candidate.id, term, log)));
    if (!copies.has(candidate) || copies.size < 2) return false;
    for (const p of notify) if (copies.has(p)) p.commit(log.length);
    return true;
  };
}
const area = (seed) => ["a", "b", "c"].map((id) => new Copy(id, seed));
const wall = { inputs: { 2: { ...idle(), action: 1, ax: 48, slot: BARRICADE } } };
const fighting = {
  inputs: {
    1: { ...idle(), fire: 2, slot: UZI },
    2: { ...idle(), fire: 2, slot: UZI },
  },
  skip: true,
};

test("area model keeps a majority write if the owner dies before notifying its backup", () => {
  const [a, b, c] = area(745);
  const oracle = new Game([1, 2], 745);
  // Put the first fighter near the north road so this short election also covers combat.
  for (const g of [a.game, b.game, c.game, oracle]) g.w.players[0].y = coord(12);
  const first = election(a, 1, [a, b, c]);
  // Two copies received the build, only A heard it was committed. C missed it.
  assert.ok(first(wall, [a, b], [a]));
  oracle.step(wall.inputs);
  assert.equal(oracle.w.players[1].barricades, capacity - 1);
  assert.deepEqual(a.game.w, oracle.w);
  assert.equal(b.game.w.players[1].barricades, capacity);
  assert.equal(election(c, 2, [b, c]), undefined, "a stale copy cannot lead");
  const replacement = election(b, 3, [b, c]);
  assert.ok(replacement);
  assert.equal(first(wall, [a, b, c]), false, "an old term cannot change the game");
  for (let step = 0; step < 270; step++) {
    assert.ok(replacement(fighting, [b, c]));
    oracle.step(fighting.inputs, true);
    c.commit(c.log.length); // Duplicate confirmation after a lost reply.
    assert.deepEqual(b.game.w, oracle.w);
    assert.deepEqual(c.game.w, oracle.w);
  }
  assert.ok(oracle.w.kills > 0);
  // A returns with a conflicting uncommitted entry. It must drop that tail.
  const healed = election(b, 4, [a, b, c]);
  assert.ok(healed(fighting, [a, b, c]));
  oracle.step(fighting.inputs, true);
  for (const p of [a, b, c]) assert.deepEqual(p.game.w, oracle.w);
});

test("area model pauses a minority, while another camp continues", () => {
  const [a, b, c] = area(11);
  const south = area(12);
  const northRun = election(a, 1, [a, b, c]);
  const southRun = election(south[0], 1, south);
  assert.equal(northRun(wall, [a, a]), false, "two replies from one browser count once");
  assert.equal(election(b, 2, [b]), undefined);
  for (let i = 0; i < 90; i++) assert.ok(southRun(fighting, south));
  assert.equal(a.game.w.tick, 0);
  assert.equal(a.game.w.players[1].barricades, capacity);
  assert.equal(south[0].game.w.tick, 90);
  for (const peer of south) assert.deepEqual(peer.game.w, south[0].game.w);
  const recovered = election(c, 3, [b, c]);
  assert.ok(recovered(wall, [b, c]));
  assert.equal(b.game.w.players[1].barricades, capacity - 1);
  assert.deepEqual(b.game.w, c.game.w);
});

test("area model transfers barricades once across two owner losses and a lost acknowledgement", () => {
  const [a, b, c] = area(27);
  const [x, y, z] = area(39);
  const send = election(a, 1, [a, b, c]);
  const receive = election(x, 1, [x, y, z]);
  const id = "battle-8/north/south/71";
  const debit = { id, amount: 4 };
  for (const replica of [x, y, z]) replica.game.w.players[0].barricades -= debit.amount;
  // The source has reserved the barricades and crashes before contacting the destination.
  assert.ok(send({ debit }, [a, b], [a]));
  const retry = election(b, 2, [b, c]);
  assert.ok(retry({ debit }, [b, c]));
  assert.equal(b.game.w.players[0].barricades, capacity - debit.amount);
  assert.equal(c.game.w.players[0].barricades, capacity - debit.amount);
  // Only a committed source record can be delivered to the destination.
  const credit = b.sent.get(id);
  assert.deepEqual(credit, debit);
  assert.equal(receive({ credit }, [x]), false);
  assert.equal(x.game.w.players[0].barricades, capacity - debit.amount);
  assert.ok(receive({ credit }, [x, y], [x]));
  assert.equal(x.game.w.players[0].barricades, capacity);
  // The acknowledgement was lost. Resend the same record to a fresh leader.
  const redeliver = election(y, 2, [y, z]);
  assert.ok(redeliver({ credit }, [y, z]));
  assert.ok(y.received.has(id));
  assert.ok(retry({ ack: id }, [b, c]));
  assert.ok(retry({ debit }, [b, c]));
  for (const source of [b, c]) {
    assert.ok(source.acknowledged.has(id));
    for (const destination of [y, z]) {
      assert.equal(
        source.game.w.players[0].barricades + destination.game.w.players[0].barricades,
        2 * capacity - debit.amount,
      );
      assert.equal(destination.game.w.players[0].barricades, capacity);
    }
  }
});
