import test from "node:test";
import assert from "node:assert/strict";
import { Departures, MatchResults, areaResults, validFinish, validResults } from "../src/match.ts";
import { roleOf, roleIcon } from "../src/roles.ts";
import { PlayerNames } from "../src/names.ts";
import { MAX_PLAYERS } from "../src/session.ts";

test("one role icon covers the host, a primary, both roles and neither", () => {
  const split = { workers: [2, 3, 4], regions: [{}, {}] };
  assert.equal(roleOf(1, 1, split), "host");
  assert.equal(roleOf(2, 1, split), "area");
  assert.equal(roleOf(3, 3, split), "both");
  assert.equal(roleOf(4, 1, split), "", "backup alone is not an area coordinator");
  assert.equal(roleOf(4, 4, split), "host");
  assert.equal(roleOf(3, 1), "");
  assert.equal(roleOf(1, 1), "host");
  assert.equal(roleIcon(""), "");
  for (const role of ["host", "area", "both"]) {
    assert.equal(roleIcon(role).match(/<svg/g).length, 1);
    assert.ok(roleIcon(role).includes('data-role="' + role + '"'));
    assert.match(roleIcon(role), /aria-label="[^"]+"/);
    assert.equal(roleIcon(role).replace(/<[^>]+>/g, ""), "", "labels do not become part of a name");
  }
});

test("in-flight scores count once across a handoff, even with repeated or late replies", () => {
  const p = { id: 1, kills: 5, built: 1, looted: 0 };
  const source = {
    sector: { w: { players: [{ ...p, id: 2 }] }, m: { out: [{ op: { k: "arrive", p } }] } },
  };
  const outgoing = areaResults(source);
  assert.deepEqual(areaResults(source, 1), [[1, 5, 1, 0]]);
  assert.deepEqual(areaResults(source, 3), []);
  const incoming = areaResults({
    sector: { w: { players: [{ ...p, kills: 6, built: 2, looted: 1 }] }, m: { out: [] } },
  });
  const board = new MatchResults([20, 40]);
  assert.equal(board.accept(50, incoming), false);
  assert.equal(board.accept(20, incoming), false);
  assert.equal(board.accept(20, [[1, 8, 7, 9]]), false);
  assert.equal(board.accept(40, [[2, -1, 0, 0]]), false);
  assert.equal(board.accept(40, outgoing), true);
  assert.deepEqual(board.list([1, 2]), [
    [1, 6, 2, 1],
    [2, 5, 1, 0],
  ]);
  assert.deepEqual(board.list([1]), [[1, 6, 2, 1]]);
  assert.deepEqual(outgoing[0], [1, 5, 1, 0]);
});

test("departures keep one name and the highest confirmed counters per seat", () => {
  const left = new Departures();
  left.record({ name: " Ada ", row: [3, 5, 1, 0] });
  const first = left.snapshot();
  left.update([3, 4, 2, 1]);
  left.update([2, 12, 0, 0]); // An area report alone cannot create a former player.
  left.record({ name: "", row: [3, 0, 0, 0] });
  left.record({ name: "Ada", row: [4, 0, 0, 0] });
  assert.deepEqual(first, [{ name: "Ada", row: [3, 5, 1, 0] }]);
  assert.deepEqual(left.snapshot(), [
    { name: "Ada", row: [3, 5, 2, 1] },
    { name: "Ada", row: [4, 0, 0, 0] },
  ]);
  const active = new PlayerNames();
  active.set(1, "Ada");
  const labels = left.labels(active, [1]);
  assert.deepEqual(
    [1, 3, 4].map((id) => labels.label(id)),
    ["Ada #1", "Ada #3", "Ada #4"],
  );
  assert.equal(active.label(1), "Ada");
  const joining = new Departures();
  joining.restore([...left.snapshot(), null, {}, { name: "Bad", row: [5, -1, 0, 0] }]);
  assert.deepEqual(joining.snapshot(), left.snapshot());
  joining.restore([]);
  assert.deepEqual(joining.snapshot(), []);
});

test("match messages stay bounded and accept a whole room", () => {
  const rows = Array.from({ length: MAX_PLAYERS }, (_, i) => [i + 1, 60, 8, 2]);
  assert.ok(validResults(rows));
  for (const bad of [
    null,
    {},
    [[0, 0, 0, 0]],
    [[1, 0]],
    [[1, 0, 0, 1.1]],
    [[1, 0, 0, "5"]],
    [...rows, rows[0]],
  ])
    assert.equal(validResults(bad), false);
  assert.equal(validFinish({ wave: 2, kills: 110, tick: 3301 }), true);
  assert.equal(validFinish({ wave: 2, kills: -1, tick: 3301 }), false);
});
