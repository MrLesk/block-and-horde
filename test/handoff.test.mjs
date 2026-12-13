import { test } from "node:test";
import assert from "node:assert/strict";
import { claim, vacate, finishVote } from "../worker/handoff.ts";
import { BALLOT_WINDOW, VOTE_MS } from "../src/session.ts";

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
