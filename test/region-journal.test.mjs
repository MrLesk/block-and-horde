import test from "node:test";
import assert from "node:assert/strict";
import { COLS, ROWS, Game, FORTIFIED, BARRICADE, equipment, coord, idle, checksum } from "../src/game.ts";
import { Directory, assign, areaBoundary } from "../src/regions/layout.ts";
import { Sector } from "../src/regions/sector.ts";
import { splitWorld } from "../src/regions/state.ts";
import { fold } from "../src/regions/recovery.ts";
import { Journal, Standby, WINDOW } from "../src/regions/journal.ts";
import { Reader, Writer } from "../src/regions/codec.ts";
import {
  picture,
  apply,
  changes,
  readPicture,
  packStage,
  readStage,
  snapshot,
} from "../src/regions/scene.ts";

function two() {
  const d = new Directory({
    regions: [
      { left: 0, right: 42, top: 0, bottom: ROWS },
      { left: 42, right: COLS, top: 0, bottom: ROWS },
    ],
    workers: [3, 4],
    seats: [
      [1, 0],
      [2, 1],
    ],
  });
  const w = new Game([1, 2], 45).w;
  w.walls = [];
  w.players[0].x = coord(41) + 5;
  w.players[1].x = coord(46);
  w.players[0].y = w.players[1].y = coord(30);
  const parts = splitWorld(w, d);
  return { d, parts, battle: parts.map((p, i) => new Sector(i, d, p)) };
}
function normalized(part) {
  const copy = structuredClone(part);
  for (const key of ["players", "zombies"]) copy.w[key].sort((a, b) => a.id - b.id);
  copy.w.walls.sort((a, b) => a.y - b.y || a.x - b.x);
  return JSON.parse(JSON.stringify(copy));
}

test("the public page codec applies deltas and never requires a missing page", () => {
  const { parts, battle } = two();
  const g = battle[0];
  const pages = new Map();
  let prev = new Map();
  for (let i = 0; i < 60; i++) {
    g.run({ 1: { ...idle(), dx: -1, sample: i } });
    const fresh = picture(g.w, g.m);
    const w = new Writer();
    packStage(w, { tick: g.w.tick, patches: changes(fresh, prev), events: g.events });
    const r = new Reader(w.done()),
      change = readStage(r);
    r.end();
    apply(pages, change.patches);
    assert.deepEqual(pages, fresh);
    const sub = new Map();
    for (const k of pages.keys()) apply(sub, [snapshot(pages, k)]);
    assert.deepEqual(sub, pages);
    assert.deepEqual(readPicture(pages, g.w.tick).players, parts[0].w.players);
    prev = fresh;
  }
});

test("a stale, skipped or corrupt acknowledgement cannot publish a future step", () => {
  const { battle } = two(),
    g = battle[0],
    j = new Journal(),
    copy = new Standby();
  const frames = [];
  for (let i = 0; i < WINDOW; i++) {
    g.run({});
    frames.push(j.record(g.copy, g.mail.batch(), g.events));
  }
  assert.equal(j.committed, 0);
  assert.throws(() => j.record(g.copy, g.mail.batch(), g.events));
  assert.throws(() => copy.append(frames[1]));
  assert.throws(() => j.confirm(WINDOW + 1));
  assert.equal(copy.append(frames[0]), 1);
  assert.equal(copy.append(frames[0]), 1);
  assert.equal(j.confirm(1).length, 1);
  assert.deepEqual(j.confirm(1), []);
  assert.throws(() => copy.append(frames[1].slice(0, -2)));
  assert.equal(copy.available, false);
  assert.throws(() => copy.snapshot());
  assert.equal(j.backlog, WINDOW - 1);
});

test("the latest standby can complete a player handoff even if either leader vanished before acknowledgement", () => {
  const { battle, d } = two();
  const logs = battle.map(() => new Journal()),
    standbys = battle.map(() => new Standby());
  let pending = [[], []],
    acks = [[], []];
  for (let t = 0; t < 24; t++) {
    const next = [[], []],
      replies = [[], []];
    for (const g of battle) {
      const i = g.area,
        j = logs[i],
        backup = standbys[i];
      for (const [to, seq] of acks[i]) g.mail.acknowledge(to, seq);
      g.run(t === 1 ? { 1: { ...idle(), dx: 1, sample: 10 } } : {}, pending[i]);
      const packet = j.record(g.copy, g.mail.batch(), g.events);
      assert.equal(backup.append(packet), t + 1);
      assert.deepEqual(normalized(backup.snapshot()), normalized(g.copy));
      for (const commit of j.confirm(backup.index)) {
        for (const e of commit.mail.out) next[e.to].push(structuredClone(e));
        for (const [to, seq] of commit.mail.ack) replies[to].push([i, seq]);
      }
    }
    for (const mode of [0, 1, 2, 3]) {
      const w = fold(
        d,
        standbys.map((b, i) => (mode & (1 << i) ? b.snapshot() : logs[i].snapshot())),
        [1, 2],
      );
      assert.equal(w.players.length, 2);
      assert.equal(w.players[0].x, coord(41) + 5 + (t ? 3 : 0));
      assert.ok(w.players.every((p) => p.barricades === equipment[BARRICADE].capacity));
    }
    pending = next;
    acks = replies;
  }
});

test("unchanged walker timers cost no public bytes and a dense region is recoverable", () => {
  const ids = Array.from({ length: 100 }, (_, i) => i + 1);
  const g = new Game(ids, 928);
  g.w.wave = 8;
  g.startWave();
  const d = new Directory(assign(g.w, 495, ids.slice(1), 13));
  const parts = splitWorld(g.w, d);
  const copies = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i],
      s = new Sector(i, d, p),
      j = new Journal(),
      b = new Standby();
    const before = picture(s.w, s.m);
    s.w.tick++;
    for (const z of s.w.zombies) z.delay--;
    for (const pl of s.w.players) pl.inv--;
    assert.equal(changes(picture(s.w, s.m), before).length, 0);
    for (let n = 0; n < 6; n++) {
      s.run({});
      const bytes = j.record(s.copy, s.mail.batch(), s.events);
      b.append(bytes);
      j.confirm(b.index);
      assert.deepEqual(normalized(b.snapshot()), normalized(s.copy));
    }
    copies.push(b.snapshot());
  }
  const x = fold(d, copies, ids),
    y = fold(d, structuredClone(parts), ids);
  assert.deepEqual(x, y);
  assert.equal(checksum(x), checksum(y));
});

test("100 areas settle competing placements and a refund after recovery", () => {
  const regions = Array.from({ length: 100 }, (_, i) => ({
    left: areaBoundary(i % 10, COLS, 10),
    right: areaBoundary((i % 10) + 1, COLS, 10),
    top: areaBoundary(Math.floor(i / 10), ROWS, 10),
    bottom: areaBoundary(Math.floor(i / 10) + 1, ROWS, 10),
  }));
  const d = new Directory({
    regions,
    workers: regions.map((_, i) => i + 3),
    seats: [
      [1, 0],
      [2, 10],
    ],
  });
  const w = new Game([1, 2], 421).w;
  for (const p of w.players) p.fortified = 1;
  w.walls = [];
  for (const [i, p] of w.players.entries()) {
    p.x = coord(3);
    p.y = coord(regions[0].bottom - 4 + 6 * i);
  }
  const parts = splitWorld(w, d);
  const a = new Sector(0, d, parts[0]),
    b = new Sector(10, d, parts[10]);
  // Both players order the block across the first horizontal cut. Only the owning area
  // commits it. Recover with the other player's returned wall still in flight.
  a.run({ 1: { ...idle(), action: 1, slot: FORTIFIED, ay: 48 } });
  b.run({ 2: { ...idle(), action: 1, slot: FORTIFIED, ay: -24 } });
  const requests = a.mail.batch().out.filter((e) => e.to === 10);
  assert.equal(requests.filter((e) => e.op.k === "construct").length, 1);
  assert.deepEqual([a.w.players[0].fortified, b.w.players[0].fortified], [0, 0]);
  b.receive([...requests, ...requests]);
  b.settle();
  assert.equal(b.m.out.filter((e) => e.op.gift?.k === "refund").length, 1);
  const snapshot = parts.map((part) => {
    const j = new Journal(),
      copy = new Standby();
    copy.append(j.record(part, { ack: [], out: part.m.out }, []));
    return copy.snapshot();
  });
  const result = fold(d, snapshot, [1, 2]);
  assert.deepEqual(
    result.players.map((p) => p.fortified),
    [1, 0],
  );
  assert.equal(result.walls.length, 1);
  assert.equal(result.walls[0].who, 2);
});

test("a camera can reuse one exact saved page after newer changes without going beyond the window", () => {
  const { battle } = two(),
    g = battle[0],
    log = new Journal(),
    backup = new Standby();
  for (let i = 0; i < WINDOW; i++) {
    g.run({ 1: { ...idle(), dx: -1, sample: i } });
    backup.append(log.record(g.copy, g.mail.batch(), g.events));
  }
  const [first, second] = log.confirm(2);
  const marker = (stage) => ({
    tick: stage.tick,
    patches: stage.patches.map((p) => ({ ...p, data: new Uint8Array(0) })),
  });
  assert.ok(first.stage.patches.length && second.stage.patches.length);
  const view = marker(first.stage);
  backup.hydrate(1, view);
  assert.deepEqual(view.patches, first.stage.patches);
  const before = backup.snapshot();
  assert.throws(() => backup.hydrate(2, marker(first.stage)), /tick/);
  assert.throws(() => backup.hydrate(0, view), /window/);
  assert.throws(() => backup.hydrate(WINDOW + 1, view), /window/);
  assert.throws(
    () =>
      backup.hydrate(1, { tick: view.tick, patches: [{ page: 119, full: false, data: new Uint8Array(0) }] }),
    /Missing/,
  );
  assert.deepEqual(backup.snapshot(), before);
  g.run({});
  backup.append(log.record(g.copy, g.mail.batch(), []));
  assert.throws(() => backup.hydrate(1, marker(first.stage)), /window/);
  const next = marker(second.stage);
  backup.hydrate(2, next);
  assert.deepEqual(next.patches, second.stage.patches);
});

test("solo checkpoints can skip wire encoding and retain the same state", () => {
  const { battle } = two(),
    s = battle[0],
    net = new Journal(),
    local = new Journal();
  for (let i = 0; i < 40; i++) {
    s.run({ 1: { ...idle(), dx: -1, sample: i } });
    const batch = s.mail.batch();
    assert.ok(net.record(s.copy, batch, s.events).length);
    assert.equal(local.record(s.copy, batch, s.events, undefined, false).length, 0);
    assert.deepEqual(local.confirm(i + 1), net.confirm(i + 1));
  }
  assert.deepEqual(local.snapshot(), net.snapshot());
});
