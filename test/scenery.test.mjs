import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  CX,
  CY,
  COLS,
  S,
  coord,
  grid,
  props,
  terrain,
  idle,
  PISTOL,
  SNIPER,
  CRATE_TICKS,
} from "../src/game.ts";
import { idx } from "../src/grid.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";

const near = (x, y) => props.find((p) => p.x === CX + x && p.y === CY + y);
const car = near(11, 5),
  drums = near(11, -9),
  box = near(-15, 8);
const id = (p) => idx(p.x + Math.floor(p.w / 2), p.y + Math.floor(p.h / 2));
const center = (p) => ({ tx: (p.x + p.w / 2) * S, ty: (p.y + p.h / 2) * S });
function setup(prop, seed = 42) {
  const g = new Game([1], seed);
  Object.assign(g.w, { wave: 9, spawning: 1, countdown: 500 });
  Object.assign(g.w.players[0], { x: coord(prop.x - 3), y: coord(prop.y), inv: 0 });
  return g;
}
function shoot(g, gun = PISTOL) {
  const p = g.w.players[0];
  p.cool = 0;
  g.step({ 1: { ...idle(), slot: gun, fire: 1, ax: 120 } });
}
function walk(g, n = 30) {
  const p = g.w.players[0];
  for (let i = 0; i < n; i++) g.move(p, { ...idle(), dx: 1 });
  return grid(p.x);
}

test("two extra barrel groups flank the opening vehicles without closing a camp exit", () => {
  const starters = props.filter(
    (p) => p.type === "barrels" && Math.abs(p.x - CX) <= 18 && Math.abs(p.y - CY) <= 12,
  );
  assert.equal(starters.length, 3);
  assert.ok(starters.every((p) => Math.hypot(p.x + 1 - CX, p.y + 1 - CY) > 8));
  assert.ok(starters.some((p) => p.x < CX) && starters.some((p) => p.x > CX));
});

test("a vehicle explodes once, gives credit and leaves every wreck tile solid to movement, fire and builds", () => {
  for (const vehicle of [car, near(-6, -16)]) {
    const g = setup(vehicle);
    const p = g.w.players[0];
    const x = vehicle.x + vehicle.w,
      y = vehicle.y + 1;
    g.spawnAt(idx(x, y), g.w.nextId++, 0, 0);
    g.w.spawning = 1;
    g.w.zombies[0].delay = 150;
    const before = g.ray(p.x, p.y, 1, 0, 200);
    const bursts = [];
    for (let i = 0; i < 10; i++) {
      shoot(g);
      bursts.push(...g.events.filter((e) => e.type === "burst"));
    }
    assert.equal(bursts.filter((e) => e.x === center(vehicle).tx && e.y === center(vehicle).ty).length, 1);
    assert.equal(bursts.length, vehicle === car ? 2 : 1, "only the nearby barrels chain");
    assert.deepEqual([g.w.kills, p.kills, p.health], [1, 1, 100]);
    assert.equal(g.ray(p.x, p.y, 1, 0, 200), before);
    assert.equal(walk(g), vehicle.x - 1);
    for (let u = vehicle.x; u < x; u++)
      for (let v = vehicle.y; v < vehicle.y + vehicle.h; v++) {
        assert.ok(g.terrain[idx(u, v)]);
        assert.equal(g.canPlace(u, v), false);
      }
    const restored = new Game([], 0, unpackWorld(packWorld(g.w)));
    shoot(restored, SNIPER);
    assert.ok(!restored.events.some((e) => e.type === "burst"));
    assert.equal(walk(restored), vehicle.x - 1);
  }
});

test("one barrel group goes off on a pistol hit, honors friendly fire and clears its footprint", () => {
  for (const on of [false, true]) {
    const g = setup(drums);
    g.w.friendlyFire = on;
    shoot(g);
    assert.equal(g.events.filter((e) => e.type === "burst").length, 1);
    assert.equal(g.w.players[0].health < 100, on);
    assert.equal(g.w.kills, 0);
    assert.ok(g.canPlace(drums.x, drums.y));
    assert.equal(walk(g), drums.x + drums.w);
  }
});

test("a wooden box opens individually, updates paths and can drop normal loot without consuming the first kill", () => {
  let drops = 0;
  for (let seed = 0; seed < 100; seed++) {
    const g = setup(box, seed);
    const p = g.w.players[0];
    const i = id(box);
    g.paths([p]);
    assert.equal(g.distance[i], 65535);
    shoot(g);
    assert.equal(g.ray(p.x, p.y, 1, 0, 120) < 3 * S, true);
    shoot(g);
    assert.equal(g.w.kills, 0);
    assert.equal(g.w.lastDrop, undefined);
    assert.equal(g.w.seed, seed);
    assert.equal(g.w.combo, undefined);
    assert.ok(!g.events.some((e) => e.type === "burst"));
    assert.ok(g.events.some((e) => e.type === "shatter"));
    g.paths([p]);
    assert.ok(g.distance[i] < 65535);
    assert.ok(g.terrain[i + 1], "the adjacent crate is intact");
    assert.ok(g.ray(p.x, p.y, 1, 0, 120) > 4 * S);
    assert.ok(g.canPlace(box.x, box.y));
    assert.equal(walk(g), box.x + 1);
    if (g.w.crates.length) {
      drops++;
      assert.equal(g.w.crates.length, 1);
      const c = g.w.crates[0];
      assert.equal(idx(grid(c.x), grid(c.y)), i);
      assert.equal(c.end, g.w.tick + CRATE_TICKS);
      p.ammo = 0;
      g.step({ 1: { ...idle(), dy: 1 } });
      assert.equal(p.looted, 1);
      assert.equal(g.w.crates.length, 0);
      assert.ok(p.ammo > 0);
    }
    assert.ok(terrain[i] && setup(box).terrain[i], "other matches still have both boxes");
  }
  assert.ok(drops > 10 && drops < 45, String(drops));
});
