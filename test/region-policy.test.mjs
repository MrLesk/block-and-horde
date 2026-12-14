import test from "node:test";
import assert from "node:assert/strict";
import { AreaPolicy, OWNER_LIMIT } from "../src/regions/policy.ts";

function report(p, t, extra = {}, backlog = 0, players = 10) {
  return p.wantsAreas(players, { tick: t * 30, hidden: false, stepMs: 3, ...extra }, t * 1000, backlog);
}
test("a healthy room starts on the owner's clock and has room to shrink without a second change", () => {
  const p = new AreaPolicy();
  assert.equal(p.startAt, 21);
  for (let n = 1; n <= OWNER_LIMIT; n++) assert.equal(report(p, n, {}, 0, n), false);
  assert.equal(report(p, 21, {}, 0, 21), true);
  assert.equal(p.keepAreas(17), true);
  assert.equal(p.keepAreas(16), false);
});
test("an early split requires independent evidence from three recent owner reports", () => {
  const p = new AreaPolicy();
  for (let i = 1; i <= 5; i++) assert.equal(report(p, i, {}, 1), false);
  assert.equal(report(p, 6, { stepMs: 19 }), false);
  assert.equal(report(p, 7, { stepMs: 18 }), false);
  assert.equal(report(p, 7, { stepMs: 18 }), false);
  assert.equal(report(p, 8), false);
  assert.equal(report(p, 9, { hidden: true }), false);
  assert.equal(report(p, 15, { stepMs: 20 }), false);
  assert.equal(report(p, 16, { stepMs: 20 }), false);
  assert.equal(report(p, 17, { stepMs: 20 }), true);
  assert.equal(report(p, 18), false);
  for (let i = 19; i <= 21; i++) assert.equal(report(p, i, {}, 2), i === 21);
  p.early = true;
  assert.equal(p.keepAreas(6), true);
  assert.equal(p.keepAreas(5), false);
  p.reset();
  assert.equal(p.keepAreas(7), false);
  assert.equal(report(p, 22, {}, 2), false);
});
test("observe a slow running game, ignore a long pause, never split very small rooms", () => {
  const p = new AreaPolicy();
  for (let i = 1; i <= 5; i++) assert.equal(report(p, i, { hidden: true }, 5, 7), false);
  for (let i = 6; i <= 9; i++) assert.equal(report(p, i, { tick: i * 17 }), i === 9);
  assert.equal(report(p, 20, { tick: 154 }), false);
  assert.equal(report(p, 21, { tick: 30, hidden: true }), false);
  p.force = true;
  assert.equal(report(p, 22, {}, 0, 7), false);
  assert.equal(report(p, 23, {}, 0, 8), true);
});
