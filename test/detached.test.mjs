import { test } from "node:test";
import assert from "node:assert/strict";
import { DetachedGuests, verifier } from "../worker/detached.ts";
import { FENCE_MS, VOTE_MS } from "../src/session.ts";

test("a cold directory restores detached seats without persisting the reconnect secret", async () => {
  const rows = new Map();
  const storage = {
    put: (key, value) => rows.set(key, structuredClone(value)),
    list: () => rows.entries(),
    delete: (key) => rows.delete(key),
  };
  const token = crypto.randomUUID();
  const proof = await verifier(token);
  const live = new DetachedGuests(storage);
  const state = {
    session: "one",
    id: 8,
    term: 2,
    standby: true,
    token,
    proof,
    grants: { start: 5, count: 2 },
  };
  assert.equal(live.add({ ...state, standby: false }), false);
  assert.equal(live.add({ ...state, counter: 10 }), false);
  assert.equal(live.add(state), true);
  assert.ok(!JSON.stringify([...rows]).includes(token));
  const cold = new DetachedGuests(storage);
  assert.deepEqual([...cold.members()], [8]);
  assert.equal(cold.find(token), undefined);
  assert.deepEqual(cold.find(proof).grants, state.grants);
  cold.remove(8);
  assert.equal(new DetachedGuests(storage).size, 0);
});

test("handoff waits for detached guests once and bounds the wait for missing browsers", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const guests = new DetachedGuests();
  const owner = { session: "one", id: 1, counter: 3 };
  let elections = 0;
  for (const id of [2, 3]) guests.add({ session: "one", id, token: crypto.randomUUID(), standby: true });
  guests.recall(owner, false, () => elections++);
  guests.remove(2);
  guests.returned();
  // The first browser saw the close event. Another might only detect a
  // missing heartbeat several seconds later.
  t.mock.timers.tick(FENCE_MS);
  assert.equal(elections, 0);
  t.mock.timers.tick(VOTE_MS - 1);
  guests.returned();
  assert.equal(elections, 0);
  t.mock.timers.tick(1);
  assert.equal(elections, 1);
  assert.equal(guests.size, 0);
  assert.equal(guests.former, undefined);
  guests.returned();
  t.mock.timers.tick(FENCE_MS + VOTE_MS);
  assert.equal(elections, 1);
  guests.add({ session: "two", id: 2, token: crypto.randomUUID(), standby: true });
  guests.recall({ ...owner, session: "two" }, true, () => elections++);
  t.mock.timers.tick(VOTE_MS);
  assert.equal(elections, 2);
});
