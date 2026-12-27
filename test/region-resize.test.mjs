import { test } from "node:test";
import assert from "node:assert/strict";
import { Directory, targetRegions, validLayout, assign, firstArea, whole } from "../src/regions/layout.ts";
import { editLayout, settled, validSeal, reshape, sealed } from "../src/regions/resize.ts";
import { transferBytes, unpackTransfer, replaceWorkers } from "../src/regions/replacement.ts";
import { fold } from "../src/regions/recovery.ts";
import { ACTIVE_LIMIT, defenseSlots, equipment, Game, CX, CY, coord } from "../src/game.ts";
import { splitWorld } from "../src/regions/state.ts";
import { startingWorld } from "./workload.ts";
import { MAX_PLAYERS } from "../src/session.ts";
import { Lab } from "./region-lab.mjs";

function drain(l, grow) {
  const owners = l.owners,
    receipts = new Map();
  for (let n = 0; n < 200; n++) {
    l.deliver();
    for (const peer of owners) {
      const s = peer.seal(grow);
      if (s) {
        assert.ok(validSeal(s, peer.d, peer.id));
        receipts.set(s.area, s);
      }
    }
    const rows = owners.map((p, i) => receipts.get(i));
    if (settled(rows, owners[0].d)) return rows;
  }
  throw Error("Could not confirm all transfers");
}

function checkResize(players, grow, regions = targetRegions(players), expected = regions + (grow ? 1 : -1)) {
  const l = new Lab(players, "bridge", { wave: 5, rtt: 4, jitter: 1, regions });
  for (let i = 0; i < 80; i++) l.play();
  const seats = l.initial.players.map((p) => p.id),
    pool = seats.slice(1);
  const old = l.owners[0].d;
  const rows = drain(l, grow);
  assert.ok(rows.some((s) => s.edges.length));
  const corrupt = structuredClone(rows);
  const edge = corrupt.find((s) => s.edges.length > 0).edges[0];
  edge[1]++;
  assert.equal(settled(corrupt, old), false);
  const plan = editLayout(old, rows, pool, 1, grow);
  assert.ok(plan);
  const { layout, change, sources } = plan;
  assert.ok(validLayout(layout, 1));
  assert.equal(layout.regions.length, expected);
  if (grow) {
    assert.equal(new Set(change.splits).size, expected - regions);
    for (const [offset, i] of change.splits.entries())
      assert.equal(sources[regions + offset], layout.workers[i]);
  }
  const d = new Directory(layout);
  const original = l.recover();
  const pieces = layout.regions.map((_, i) => {
    const from = l.clients.get(sources[i]);
    const old = from.copy(from.worker);
    const own = l.clients.get(layout.workers[i]);
    if (from === own) return reshape(old, i, d, change);
    if (grow) {
      const part = reshape(old, i, d, change);
      return unpackTransfer(transferBytes(i, part));
    }
    const incoming = unpackTransfer(transferBytes(i, old), true);
    return reshape(own.copy(own.worker), i, d, change, incoming);
  });
  const result = fold(d, pieces, seats);
  for (const key of [
    "players",
    "zombies",
    "walls",
    "crates",
    "grenades",
    "rockets",
    "wave",
    "kills",
    "packs",
    "peak",
    "nextId",
    "spawned",
    "spawning",
  ])
    assert.deepEqual(result[key], original[key], key);
  const tickets = (parts) =>
    parts
      .flatMap(({ m }) =>
        m.ids.flatMap(([id, ordinal, n]) => Array.from({ length: n }, (_, i) => [id + i, ordinal + i])),
      )
      .sort(([a], [b]) => a - b);
  assert.deepEqual(tickets(pieces), tickets(l.owners.map((o) => o.copy(o.worker))));
  for (const slot of defenseSlots) {
    const { stock } = equipment[slot];
    const total = (players) => players.reduce((n, p) => n + p[stock], 0);
    assert.equal(total(pieces.flatMap((c) => c.w.players)), total(original.players), stock);
  }
  assert.equal(
    pieces.reduce((n, c) => n + c.m.cap + c.w.zombies.length, 0),
    ACTIVE_LIMIT,
  );
}
test("growing an active region sends only its departing half and preserves every ticket", () =>
  checkResize(24, true));
test("several donors can double the area count in one pause", () => checkResize(48, true, 3, 6));
test("a partial batch moves only the requested number of areas", () => checkResize(36, true, 3, 5));
test("merging a quiet pair preserves players, zombies, rankings and team supplies", () =>
  checkResize(27, false));

test("a proposed border keeps nearby pairs together when both cuts split the work evenly", () => {
  const ids = [1, 2, 3, 4];
  const [camp] = splitWorld(new Game(ids).w, new Directory(firstArea(1, ids, [])));
  function checkPairs(...positions) {
    camp.w.players.forEach((p, i) => {
      p.x = coord(positions[i][0]);
      p.y = coord(positions[i][1]);
    });
    const { cut } = sealed(0, 1, camp, whole, true);
    assert.deepEqual(cut.half[0].people, [1, 2]);
    assert.deepEqual(cut.half[1].people, [3, 4]);
  }
  // Both center lines put two players on each side. Only one runs through both pairs.
  checkPairs([CX - 1, 10], [CX, 10], [CX - 1, whole.bottom - 11], [CX, whole.bottom - 11]);
  checkPairs([12, CY - 1], [12, CY], [whole.right - 13, CY - 1], [whole.right - 13, CY]);
});

test("an absent primary is replaced in the same slot and can leave its seat offline", () => {
  const l = new Lab(20),
    old = l.owners[0].d;
  const live = l.layout.seats.map(([id]) => id);
  const previous = l.layout.workers[0];
  const sources = l.owners.map((p) => p.id);
  sources[0] = sources[1];
  const result = replaceWorkers(
    old,
    live,
    live.filter((id) => id !== previous),
    1,
    sources,
  );
  assert.ok(result);
  assert.deepEqual(result.regions, l.layout.regions);
  assert.notEqual(result.workers[0], previous);
  assert.equal(result.workers[1], l.layout.workers[1]);
  result.away = [previous];
  assert.ok(validLayout(result, 1));
  const d = new Directory(result);
  assert.deepEqual(d.neighbors(previous), []);
  assert.ok(result.workers.every((id) => !d.neighbors(id).includes(previous)));
  result.away = [result.workers[0]];
  assert.equal(validLayout(result, 1), false);
});

test("each new owner uses existing routes between all retained workers, even across square counts", () => {
  const w = startingWorld(1000, 435, "split");
  const pool = w.players.slice(1, 101).map((p) => p.id);
  for (let n = 12; n < 100; n++) {
    const d = new Directory(assign(w, 435, pool, n));
    const parts = splitWorld(w, d);
    const rows = parts.map((p, i) => sealed(i, 1, p, d.layout.regions[i], true));
    const edit = editLayout(d, rows, pool.slice(0, n + 1), 1, true, "propose");
    const next = new Directory(edit.layout);
    assert.deepEqual(next.layout.workers.slice(0, n), d.layout.workers);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++)
        if (next.linked(i, j))
          assert.ok(
            d.linked(i, j),
            "Unnecessary reconnection " + i + " to " + j + " while growing from " + n,
          );
  }
});

test("more volunteers can take a full roster to 100 areas without losing any state", () => {
  const w = startingWorld(MAX_PLAYERS, 435, "split");
  const game = new Game([], 0, w);
  w.wave = 4;
  game.startWave();
  const ids = w.players.map((p) => p.id),
    pool = ids.slice(1, 101);
  let d = new Directory(assign(w, 435, pool, 13)),
    parts = splitWorld(w, d);
  for (const expected of [26, 52, 100]) {
    const rows = (draft) => parts.map((part, i) => sealed(i, 1, part, d.layout.regions[i], true, draft));
    const proposal = editLayout(d, rows(), pool, 1, true, "propose");
    const draft = {
      layout: proposal.layout,
      keep: proposal.change.keep,
      other: proposal.change.other,
      splits: proposal.change.splits,
    };
    const reports = rows(draft);
    assert.ok(reports.every((s, i) => validSeal(s, d, d.layout.workers[i])));
    assert.ok(settled(reports, d));
    const { layout, change, sources } = editLayout(d, reports, pool, 1, true, draft);
    assert.equal(layout.regions.length, expected);
    assert.ok(validLayout(layout, 1));
    const next = new Directory(layout);
    parts = layout.regions.map((_, i) => {
      const from = d.layout.workers.indexOf(sources[i]);
      const part = reshape(parts[from], i, next, change);
      if (from === i) return part;
      assert.ok(next.linked(from, i));
      return unpackTransfer(transferBytes(i, part));
    });
    const check = fold(next, structuredClone(parts), ids);
    assert.deepEqual(check.players, w.players);
    assert.equal(check.spawning, w.spawning);
    assert.equal(
      parts.reduce((n, c) => n + c.m.cap + c.w.zombies.length, 0),
      ACTIVE_LIMIT,
    );
    d = next;
  }
});

test("an inconsistent split report cannot lose a player or mint spare zombie slots", () => {
  const game = new Game([1, 2, 3, 4, 5, 6, 7, 8], 37);
  const d = new Directory(assign(game.w, 12, [2, 3, 4, 5], 2));
  const parts = splitWorld(game.w, d),
    area = parts.findIndex((p) => p.w.players.length >= 2);
  const make = () => sealed(area, 2, parts[area], d.layout.regions[area], true);
  const valid = (s) => validSeal(s, d, d.layout.workers[area]);
  assert.ok(valid(make()));
  const copied = make(),
    [x, y] = copied.cut.half;
  const [big, small] = x.people.length >= y.people.length ? [x, y] : [y, x];
  big.people.pop();
  small.people.push(big.people[0]);
  assert.ok(!valid(copied));
  const count = make();
  count.count.zombies++;
  assert.ok(!valid(count));
  const edge = make();
  edge.edges = [
    [1 - area, 77, 66],
    [1 - area, 88, 66],
  ];
  assert.ok(!valid(edge));
  const stranger = make();
  stranger.count.people[0] = 1000;
  assert.ok(!valid(stranger));
  const zero = make();
  zero.cut.rects[0].right = zero.cut.rects[0].left;
  assert.ok(!valid(zero));
});
