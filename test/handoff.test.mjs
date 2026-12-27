import { test } from "node:test";
import assert from "node:assert/strict";
import { claim, vacate, finishVote, passHost } from "../worker/handoff.ts";
import { Reservations } from "../worker/continuity.ts";
import { Room } from "../src/room.ts";
import { BALLOT_WINDOW, FENCE_MS, HOST_REJOIN_MS, VOTE_MS } from "../src/session.ts";
import { GAME_VERSION } from "../src/version.ts";

test("a host timeout preserves only the guest seat for a limited time after the vote starts", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const seats = new Reservations();
  const token = crypto.randomUUID();
  const owner = { session: "one", id: 3, term: 2, counter: 4, version: GAME_VERSION, token, run: {} };
  const voters = [{ peer: { standby: true } }];
  const expired = [];
  const release = (state) => expired.push(state.id);
  seats.close(owner, 1006, "", false, (state, timedOut) =>
    seats.prepareVote(state, voters, release, timedOut),
  );
  assert.equal(seats.owner, owner);
  t.mock.timers.tick(FENCE_MS);
  assert.equal(seats.owner, undefined);
  assert.equal(owner.returning, 3);
  assert.deepEqual(seats.find(token), { session: "one", id: 3, term: 3, token });
  t.mock.timers.tick(HOST_REJOIN_MS - 1);
  assert.deepEqual(expired, []);
  t.mock.timers.tick(1);
  assert.deepEqual(expired, [3]);
  assert.equal(seats.find(token), undefined);
});

test("after a handoff the upstream route and ping belong to the new host, not P1", () => {
  const room = new Room(false, "TEST23", {}, {});
  room.id = 3;
  room.leaderId = 2;
  room.paths.set(1, "lan");
  room.paths.set(3, "direct");
  room.peers.set(1, { online: true, viaTurn: true, ms: 56 });
  assert.equal(room.pathFor(2), "relayed");
  assert.equal(room.pingFor(2), 56);
  assert.equal(room.pathFor(1), "lan");
  assert.equal(room.pingFor(1), undefined);
});

test("a departing host's reconnect deadline cannot close the next host's link", (t) => {
  const previous = globalThis.window;
  globalThis.window = globalThis;
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const room = new Room(true, "TEST23", {}, {});
  room.debug = true;
  room.id = room.leaderId = 2;
  room.term = 1;
  room.passing = { request: 1, target: 1, sent: true };
  // P1 and P3 have seen the switch and closed their old channels.
  // P2 is still the host until its confirmation arrives.
  room.waitForReturn(1, FENCE_MS);
  room.waitForReturn(3, FENCE_MS);
  t.mock.timers.tick(100);
  room.changeLeader({ type: "leader", term: 2, id: 1 });
  assert.equal(room.host, false);
  const upstream = { online: true, pc: { close: () => assert.fail("dropped the new host") } };
  room.peers.set(1, upstream);
  t.mock.timers.tick(FENCE_MS);
  assert.equal(room.peers.get(1), upstream);
  assert.equal(room.reconnecting(3), false);
});

test("losing both host channels together never reports an area failure to the lost host", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const room = new Room(false, "TEST23", {}, {});
  room.id = 2;
  room.leaderId = 4;
  const regions = room.regions,
    links = { peers: new Map() },
    reports = [];
  regions.phase = "run";
  regions.links = links;
  regions.post = (to, msg) => reports.push([to, msg.id]);
  room.peers.set(1, { online: true });
  regions.reportLoss(links, 4);
  room.peers.delete(1);
  t.mock.timers.tick(100);
  assert.deepEqual(reports, []);

  // A new upstream or repaired area also invalidates the old report.
  room.peers.set(1, { online: true });
  regions.reportLoss(links, 4);
  room.peers.set(1, { online: true });
  t.mock.timers.tick(100);
  regions.reportLoss(links, 4);
  links.peers.set(4, {});
  t.mock.timers.tick(100);
  assert.deepEqual(reports, []);

  // Losing just the area link still triggers repair. Other peers'
  // reports do not wait for a room channel check.
  links.peers.clear();
  regions.reportLoss(links, 4);
  regions.reportLoss(links, 3);
  assert.deepEqual(reports, [[4, 3]]);
  t.mock.timers.tick(100);
  assert.deepEqual(reports, [
    [4, 3],
    [4, 4],
  ]);
});

test("a planned host change needs a complete, ready debug room from one term", () => {
  const owner = { session: "one", id: 1, term: 3, counter: 4, version: 10, debug: true, proof: "first" };
  const guest = { session: "one", id: 4, term: 3, phase: "negotiated", standby: true, proof: "last" };
  const endpoint = (peer) => ({
    peer,
    messages: [],
    save(state) {
      this.peer = state;
    },
    send(message) {
      this.messages.push(message);
    },
  });
  const a = endpoint(owner),
    b = endpoint(guest);
  for (const invalid of [{ debug: undefined }, { counter: undefined }, { vacancy: {} }])
    assert.equal(passHost({ ...owner, ...invalid }, [a, b], {}, 4, 2), false);
  for (const invalid of [{ session: "two" }, { term: 2 }, { phase: "offer" }, { standby: false }])
    assert.equal(passHost(owner, [a, endpoint({ ...guest, ...invalid })], {}, 4, 2), false);
  assert.equal(passHost(owner, [a, b], {}, 4, 3), false);
  assert.equal(passHost(owner, [a, b], {}, 1, 2), false);
  assert.equal(passHost(owner, [a, b], {}, 2, 2), false);
  assert.equal(passHost(owner, [b], {}, 4, 1), false);
  assert.deepEqual([a.messages, b.messages], [[], []]);
  assert.equal(passHost(owner, [a, b], {}, 4, 2), true);
  assert.deepEqual(b.messages[0].members, [1]);
  assert.equal(a.peer.counter, undefined);
  assert.equal(a.peer.standby, true);
  assert.equal(b.peer.counter, 4);
  assert.equal(b.peer.term, 4);
  assert.equal(b.peer.proof, "last");
  assert.equal(a.peer.proof, "first");
  assert.equal(passHost(owner, [a, b], {}, 4, 2), false);
});

function election(n) {
  const members = Array.from({ length: n }, (_, i) => ({
    peer: { session: "one", id: i + 2, standby: true, compact: true },
    save(state) {
      this.peer = state;
    },
    send(msg) {
      if (msg.type === "leader") this.leader = msg.id;
    },
    close() {
      this.closed = true;
    },
  }));
  const owner = { session: "one", id: 1, counter: n + 1, version: 5 };
  vacate(owner, members, {});
  return {
    members,
    ballot(index, revision, rank, digest, active = true) {
      claim(members[0], members[index], rank, () => members, {}, revision, active, digest);
    },
    finish() {
      finishVote(members[0].peer, members, {});
    },
    winner(id) {
      assert.ok(members.every((m) => m.leader === id));
    },
  };
}
test("a damaged copy cannot beat matching peers through rank or an implausible revision", () => {
  for (const proposed of [57, Number.MAX_SAFE_INTEGER]) {
    const vote = election(3);
    vote.ballot(0, proposed, 15, 456);
    vote.ballot(1, 57, 3, 111);
    vote.winner(undefined);
    vote.ballot(2, 57, 6, 111);
    vote.winner(4);
  }
  const fresh = election(3);
  fresh.ballot(0, 58, 8, 444);
  fresh.ballot(1, 57, 7, 111);
  fresh.ballot(2, 57, 15, 111);
  fresh.winner(2);
});
test("a live majority proceeds after the short collection window, one slow voter cannot replace it", (t) => {
  let time = 1234;
  t.mock.method(Date, "now", () => time);
  const vote = election(3);
  vote.ballot(1, 10, 7, 111);
  vote.ballot(0, 10, 8, 111);
  vote.finish();
  vote.winner(undefined);
  time += BALLOT_WINDOW;
  vote.finish();
  vote.winner(2);
  vote.ballot(2, 11, 15, 222);
  vote.winner(2);
});
test("a vote without any usable game copy ends explicitly rather than waiting forever", (t) => {
  let time = 1234;
  t.mock.method(Date, "now", () => time);
  const vote = election(2);
  vote.ballot(0, 10, 0);
  vote.ballot(1, 11, 0);
  time += VOTE_MS;
  vote.finish();
  assert.ok(vote.members.every((p) => p.closed && !p.leader));
});
