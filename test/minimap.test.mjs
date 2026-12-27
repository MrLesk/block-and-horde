import test from "node:test";
import assert from "node:assert/strict";
import { Game, FORTIFIED, COLS, ROWS, coord } from "../src/game.ts";
import { pixelTile, tile } from "../src/regions/state.ts";
import { Reader, Writer } from "../src/regions/codec.ts";
import { playerRow } from "../src/regions/scene.ts";
import { VisualReceiver, VisualSender } from "../src/regions/visual.ts";
import { ACROSS, MapFeed, mapTiles, readMap, writeMap } from "../src/regions/minimap.ts";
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
