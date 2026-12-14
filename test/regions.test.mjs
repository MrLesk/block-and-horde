import test from "node:test";
import assert from "node:assert/strict";
import { startingWorld } from "./workload.ts";
import { Game, COLS, ROWS, coord } from "../src/game.ts";
import {
  Directory,
  assign,
  validLayout,
  contains,
  targetRegions,
  requiredSaves,
  requiredReports,
  partition,
  size,
} from "../src/regions/layout.ts";

const ids = (n) => Array.from({ length: n }, (_, i) => i + 1);
const seeded = (n) => new Game(ids(n), 39);

test("adaptive cuts assign every tile exactly once for 1 to 100 regions", () => {
  const { w } = seeded(100);
  w.wave = 10;
  new Game([], 0, w).startWave();
  for (let n = 1; n <= 100; n++) {
    const regions = partition(w, n);
    assert.equal(regions.length, n);
    const map = new Directory({ regions, workers: ids(n), seats: [] });
    assert.equal(
      regions.reduce((a, r) => a + size(r), 0),
      COLS * ROWS,
    );
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) assert.ok(contains(regions[map.at(x, y)], x, y));
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++)
        if (a !== b) {
          const via = map.via(a, b);
          assert.ok(map.linked(a, via));
          assert.ok(via === b || map.linked(via, b));
        }
  }
});

test("one access connection per client, direct redundant copies and no game work on the room owner", () => {
  for (const n of [8, 10, 32, 64, 100, 500, 1000]) {
    const { w } = seeded(n),
      t = targetRegions(n);
    const plan = assign(w, 32, ids(n).slice(1), t);
    assert.ok(validLayout(plan, 1));
    assert.deepEqual(plan, assign(w, 32, ids(n).slice(1), t));
    const map = new Directory(plan);
    for (const id of ids(n)) {
      const neighbors = map.neighbors(id);
      if (!plan.workers.includes(id)) assert.equal(neighbors.length, 1);
      for (const to of neighbors) assert.ok(map.neighbors(to).includes(id));
    }
    for (let a = 0; a < t; a++) {
      const copies = map.backups(a);
      assert.equal(new Set([a, ...copies]).size, 4);
      assert.ok(copies.every((b) => map.linked(a, b)));
    }
    const invalid = structuredClone(plan);
    invalid.regions[1].left = invalid.regions[1].right;
    assert.equal(validLayout(invalid, 1), false);
  }
});

test("a crowd attracts more owners than an equally sized empty patch", () => {
  const { w } = seeded(100);
  for (const p of w.players) {
    p.x = coord(35 + (p.id % 10));
    p.y = coord(26 + Math.floor(p.id / 10));
  }
  const map = new Directory({ regions: partition(w, 13), workers: ids(13), seats: [] });
  const busy = new Set(w.players.map((p) => map.player(p)));
  const empty = new Set(w.players.map((p) => map.at(Math.floor(p.x / 12) - 34, Math.floor(p.y / 12) - 25)));
  assert.ok(busy.size > empty.size, [busy.size, empty.size]);
});

test("any group of surviving reports needed for recovery includes a saved copy of the last result", () => {
  for (const n of [2, 3, 4, 5, 12, 56, 100]) {
    const map = new Directory({ regions: partition(seeded(100).w, n), workers: ids(n), seats: [] });
    const assigned = map.backups(0),
      k = assigned.length;
    const writes = requiredSaves(k),
      reports = requiredReports(k);
    assert.equal(k, Math.min(n - 1, 3));
    assert.equal(writes, n >= 4 ? 2 : 1);
    assert.equal(reports, n === 2 ? 1 : 2);
    const count = (mask) => assigned.filter((_, i) => mask & (1 << i)).length;
    for (let saved = 1; saved < 1 << k; saved++)
      for (let seen = 1; seen < 1 << k; seen++)
        if (count(saved) >= writes && count(seen) >= reports)
          assert.ok(seen & saved, "Two disjoint groups could disagree on publication");
  }
});

test("initial camera assignments keep nearby controls local and share the upload in a crowd", () => {
  for (const n of [100, 200, 1000, 1701]) {
    const w = startingWorld(n, 435, "split");
    const areas = targetRegions(n);
    const layout = assign(w, 435, ids(n).slice(1), areas);
    const d = new Directory(layout);
    const load = new Uint16Array(areas);
    let local = 0,
      detour = 0;
    for (const p of w.players) {
      if (layout.workers.includes(p.id)) continue;
      const a = d.seats.get(p.id),
        b = d.player(p);
      load[a]++;
      if (a === b) local++;
      else if (!d.linked(a, b)) detour++;
    }
    const guests = n - areas;
    assert.ok(local >= guests / 2, "Most views should start on their own area");
    assert.ok(detour <= guests / 50, "Few opening routes should need a third area");
    assert.ok(Math.max(...load) <= Math.ceil(n / areas) + 1, "Avoid overloading a single camera service");
  }
});
