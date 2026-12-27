import test from "node:test";
import assert from "node:assert/strict";
import { Game, FORTIFIED, TURRET, COLS, ROWS, coord } from "../src/game.ts";
import { pixelTile, tile } from "../src/regions/state.ts";
import { Reader, Writer } from "../src/regions/codec.ts";
import { key, PLAYER, playerRow } from "../src/regions/scene.ts";
import { VisualReceiver, VisualSender } from "../src/regions/visual.ts";
import { ACROSS, MapFeed, mapTiles, readMap, writeMap, trackActions } from "../src/regions/minimap.ts";
import { Lab } from "./region-lab.mjs";

const empty = () => mapTiles(new Map());

test("camera updates preserve unchanged layers and start fresh on reconnect", () => {
  const { w } = new Game([1]);
  const camera = {
    tick: 20,
    wave: 2,
    rest: 90,
    me: playerRow(w.players[0], 20),
    people: new Map(),
    objects: new Map(),
    events: [],
    rescue: { id: 2, x: coord(10), y: coord(9) },
  };
  const send = new VisualSender(),
    receive = new VisualReceiver(1);
  const frame = (minimap) => {
    const bytes = send.encode(4, { ...camera, minimap });
    const r = new Reader(bytes.subarray(1));
    receive.apply(r);
    r.end();
    assert.equal(receive.rest, camera.rest);
    assert.deepEqual(receive.rescue, camera.rescue);
    assert.deepEqual(receive.minimap, minimap);
    return bytes.length;
  };
  const start = empty();
  start.walls = new Set([0, COLS * ROWS - 1, 1203, 500, 33]);
  start.zombies.add(ACROSS - 1);
  start.down.add(tile(10, 9));
  const first = frame(start);
  const held = receive.minimap;
  assert.ok(frame(start) < first);
  assert.equal(receive.minimap, held);
  const moved = { ...start, walls: new Set(start.walls), zombies: new Set([0, 60]) };
  moved.walls.delete(500);
  moved.walls.add(501);
  frame(moved);
  assert.deepEqual(held, start);
  const again = new VisualReceiver(1);
  again.apply(new Reader(new VisualSender().encode(4, { ...camera, minimap: moved }).subarray(1)));
  assert.deepEqual(again.minimap, moved);
  frame(empty());
});

test("hordes straddling a border stay visible until both areas clear their side", () => {
  const feed = new MapFeed();
  const left = empty(),
    right = empty();
  left.zombies.add(1);
  right.zombies.add(1);
  feed.update(0, left);
  feed.update(1, right);
  assert.deepEqual(feed.current.zombies, new Set([1]));
  feed.update(0, empty());
  assert.deepEqual(feed.current.zombies, new Set([1]));
  feed.update(1, empty());
  assert.deepEqual(feed.current, empty());
});

test("area maps reject misplaced, duplicate and out-of-range cells and missing baselines", () => {
  const tiles = empty();
  tiles.walls.add(tile(8, 10));
  const out = new Writer();
  writeMap(out, tiles);
  const left = { left: 0, top: 0, right: 8, bottom: ROWS };
  assert.throws(() => readMap(new Reader(out.done()), undefined, left), /outside area/);
  const invalid = (...values) => {
    const bytes = new Writer();
    for (const n of values) bytes.uint(n);
    return () => readMap(new Reader(bytes.done()));
  };
  assert.throws(invalid(5, 5, 0), /Invalid minimap cell/);
  assert.throws(invalid(1, 5, COLS * ROWS - 1, 1), /Invalid minimap cell/);
  assert.throws(invalid(0), /baseline/);
});

for (const regions of [1, 2]) {
  test(`the minimap reaches distant camps across ${regions} area(s) without expanding the camera`, () => {
    const l = new Lab(10, "split", {
      regions,
      live: false,
      screen: [200, 150],
      edit(w) {
        w.intermission = 900;
        w.spawning = 2;
        w.players[1].health = 0;
        const game = new Game([], 0, w);
        game.place(148, 88, FORTIFIED, 2);
        game.spawnAt(tile(12, 32), w.nextId++, 0, 0);
        game.spawnAt(tile(154, 80), w.nextId++, 1, 0);
      },
    });
    const advance = () => {
      // No new input or local motion to trigger an ordinary camera update.
      for (let i = 0; i < 38; i++) l.play(() => undefined);
    };
    advance();
    const [me, fallen] = l.initial.players;
    for (const id of l.clients.keys()) {
      const { w, minimap } = l.views.get(id);
      assert.ok(w.players.length < 10);
      assert.equal(w.zombies.length, 0);
      assert.ok(!w.walls.some((b) => b.x === 148));
      assert.ok(minimap?.walls.has(tile(148, 88)));
      assert.equal(minimap.walls.size, l.initial.walls.length);
      assert.deepEqual(minimap.zombies, new Set([3 + 8 * ACROSS, 38 + 20 * ACROSS]));
      assert.ok(minimap.allies.has(pixelTile(me.x, me.y)));
      assert.deepEqual(minimap.down, new Set([pixelTile(fallen.x, fallen.y)]));
    }
    for (const { sector } of l.owners) {
      const w = sector.w;
      w.walls = w.walls.filter((b) => b.x !== 148);
      w.zombies.length = 0;
      const p = w.players.find((p) => p.id === fallen.id);
      if (p) Object.assign(p, { x: coord(109), health: 100 });
    }
    advance();
    for (const { minimap } of l.views.values()) {
      assert.ok(!minimap.walls.has(tile(148, 88)));
      assert.equal(minimap.zombies.size, 0);
      assert.equal(minimap.down.size, 0);
      assert.ok(minimap.allies.has(pixelTile(coord(109), fallen.y)));
    }
  });
}

test("bird view requests distant teammates' actions without moving the combat camera", () => {
  const size = [200, 150, false, false];
  const l = new Lab(10, "split", {
    regions: 2,
    screen: size,
    live: false,
    edit(w) {
      w.wave = 4;
      w.spawning = 1;
      w.countdown = 1200;
    },
  });
  const commands = (id) => ({ dx: 0, dy: 0, ax: 10, ay: 0, fire: id === 2 ? 1 : 0, action: 0 });
  const advance = () => {
    for (let i = 0; i < 35; i++) l.play(commands);
  };
  advance();
  const host = () => l.views.get(1);
  assert.ok(!host().minimap.team?.size);
  size[3] = true;
  advance();
  for (const { w, minimap } of l.views.values()) {
    assert.equal(minimap.team?.size, 10);
    assert.ok(w.players.length < 10);
  }
  assert.ok(!host().w.players.find((p) => p.id === 2));
  const shot = host().minimap.team.get(2);
  assert.equal(shot.activity, "Firing");
  assert.equal(shot.health, 100);
  assert.equal(shot.tile, pixelTile(l.initial.players[1].x, l.initial.players[1].y));
  size[3] = false;
  advance();
  assert.ok(!host().minimap.team?.size);
  assert.ok(host().minimap.allies.has(shot.tile));
  size[3] = true;
  advance();
  assert.equal(host().minimap.team.get(2).activity, "Firing");
});

test("bird actions follow confirmed player effects, movement and revives, ignoring automatic turrets", () => {
  const { w } = new Game([1, 2], 435);
  const recent = new Map();
  const positions = (prior) =>
    mapTiles(
      new Map([[0, new Map(w.players.map((p) => [key(PLAYER, p.id), playerRow(p, w.tick)]))]]),
      recent,
      prior,
    );
  const initial = positions();
  const [me, ally] = w.players;
  me.x += 12;
  assert.equal(positions(initial).team.get(me.id).activity, "Moving");
  for (const [type, action] of [
    ["place", "Building"],
    ["repair", "Repairing"],
    ["remove", "Removing"],
    ["fire", "Firing"],
    ["toss", "Throwing"],
  ]) {
    trackActions(recent, [
      { type, who: me.id },
      { type: "fire", gun: TURRET, who: ally.id },
    ]);
    const now = positions(initial);
    assert.equal(now.team.get(me.id).activity, action);
    assert.equal(now.team.get(ally.id).activity, "Ready");
  }
  me.health = 0;
  assert.equal(positions().team.get(me.id).activity, "Down");
  me.revive = 10;
  assert.equal(positions().team.get(me.id).activity, "Reviving");
});
test("detailed map changes preserve separate players on the same tile and remove departed players", () => {
  const first = empty(),
    last = empty();
  first.team.set(2, { tile: 100, health: 99, activity: "Firing" });
  first.team.set(3, { tile: 100, health: 0, activity: "Down" });
  last.team.set(2, { tile: 300, health: 45, activity: "Building" });
  const transfer = (tiles, prior) => {
    const writer = new Writer();
    writeMap(writer, tiles, prior, true);
    const reader = new Reader(writer.done());
    const next = readMap(reader, prior, undefined, true);
    reader.end();
    return next;
  };
  const both = transfer(first);
  assert.deepEqual(both.team, first.team);
  assert.ok(both.down.has(100) && both.allies.has(100));
  const alone = transfer(last, both);
  assert.deepEqual(alone.team, last.team);
  assert.deepEqual(alone.allies, new Set([300]));
  assert.equal(alone.down.size, 0);
  assert.equal(both.team.size, 2);
  const bad = (id, spot, hp, action) => () =>
    readMap(new Reader(new Uint8Array([1, 1, 1, 1, id, spot, hp, action])), undefined, undefined, true);
  assert.throws(bad(0, 1, 1, 1), /player/);
  assert.throws(bad(1, 1, 101, 0), /number/);
  assert.throws(bad(1, 1, 1, 99), /teammate/);
});
