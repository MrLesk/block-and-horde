import test from "node:test";
import assert from "node:assert/strict";
import { Game, coord, CX, CY, gore, BAZOOKA, SPIKES, TURRET } from "../src/game.ts";
import { LASHER } from "../src/infected.ts";
import { Bites, windingUp } from "../src/bite-effects.ts";
import { combatEffects } from "../src/effects.ts";
import { rescuePoint } from "../src/rescue.ts";

test("the wind-up respects walls and protection and a confirmed lunge stays on its attacker", () => {
  const g = new Game(),
    p = g.w.players[0];
  const z = { id: 74, x: CX + 1, y: CY, kind: 0, delay: 5 };
  assert.ok(!windingUp(g, z, p));
  p.inv = 0;
  assert.ok(windingUp(g, z, p));
  const lasher = { ...z, x: CX + 3, kind: LASHER };
  assert.ok(windingUp(g, lasher, p));
  g.place(CX + 2, CY);
  assert.ok(windingUp(g, lasher, p));
  g.place(CX + 1, CY);
  assert.ok(!windingUp(g, lasher, p));
  const fx = new Bites();
  const hit = { type: "ouch", x: p.x, y: p.y, who: 1 };
  fx.add(hit, 1, 100);
  assert.equal(fx.attacker(z), undefined);
  fx.add({ ...hit, tx: coord(z.x), ty: coord(z.y) }, 1, 200);
  assert.equal(fx.attacker(z).dx, -1);
  assert.equal(fx.attacker({ ...z, id: 12 }), undefined);
  fx.expire(450);
  assert.equal(fx.attacker(z), undefined);
});

test("the wind-up and swing face the turret without marking the builder as hurt", () => {
  const g = new Game();
  const [p] = g.w.players;
  const z = { id: 74, x: CX + 2, y: CY, kind: 0, delay: 5, hp: 1 };
  g.place(CX + 3, CY, TURRET, p.id);
  const target = g.closerTurret(z);
  assert.ok(windingUp(g, z, target));
  g.w.zombies.push(z);
  z.delay = 1;
  g.horde();
  const hit = g.events.find((e) => e.type === "turretStrike");
  assert.deepEqual(hit, {
    type: "turretStrike", kind: z.kind, x: coord(CX + 3), y: p.y, tx: coord(z.x), ty: p.y,
  });
  const fx = new Bites();
  fx.add(hit, p.id, 100);
  const swing = fx.attacker(z);
  assert.equal(swing.dx, 1);
  assert.equal(swing.who, undefined);
  assert.equal(p.health, 100);
});

test("a confirmed lash stays visible if the attacker leaves the camera before impact", () => {
  const fx = new Bites();
  const p = { id: 1, x: coord(CX), y: coord(CY) };
  const tx = coord(CX - 3);
  fx.add({ type: "ouch", x: p.x, y: p.y, who: 1, tx, ty: p.y, kind: LASHER }, 1, 100);
  assert.equal(fx.attacker({ x: CX - 3, y: CY, id: 2, kind: 0 }), undefined);
  for (const reduced of [true, false]) {
    const pixels = [];
    const canvas = {
      fillRect(x, y, w, h) {
        pixels.push([x, y, w, h]);
      },
    };
    fx.draw(canvas, 125, reduced, p);
    assert.ok(pixels.some(([x]) => x === tx + 5));
    assert.ok(pixels.some(([x, y]) => x === p.x && y === p.y - 6));
  }
});

test("a dense chain samples debris across the fight and keeps the original explosions and player feedback", () => {
  const blasts = [
    { type: "burst", x: 7, y: 2, radius: 72 },
    { type: "burst", x: 43, y: 20, radius: 72 },
  ];
  const important = [
    ...blasts,
    { type: "down" },
    { type: "pickup" },
    { type: "revive" },
    { type: "wave" },
    { type: "ouch" },
  ];
  const events = [...blasts];
  for (let i = 0; i < 265; i++) {
    events.push({ type: "kill", x: i, burst: { who: 1, tx: 0, ty: 0 } });
    if (!(i % 3)) events.push({ type: "burst", x: i, radius: gore.radius });
  }
  events.push(...important.slice(2));
  const output = combatEffects(events);
  assert.equal(events.length, 361);
  assert.deepEqual(
    output.filter((e) => important.includes(e)),
    important,
  );
  assert.ok(output.length <= important.length + 32 + 12);
  assert.ok(output.some((e) => e.x > 245));
  assert.equal(combatEffects(important), important);
});

test("an explosion sends one breach warning per area regardless of how many blocks it breaks", () => {
  for (const n of [2, 7]) {
    const g = new Game();
    g.w.friendlyFire = true;
    for (const wall of [...g.w.walls]) g.remove(wall);
    for (const x of [CX - 9, CX + 9]) {
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g.place(x + i - 3, CY + j - 3, SPIKES, 1);
      g.explode({ who: 1, tx: coord(x), ty: coord(CY) }, BAZOOKA);
    }
    assert.equal(g.w.walls.length, 0);
    assert.equal(g.events.filter((e) => e.type === "break").length, 2 * n * n);
    const effects = combatEffects(g.events);
    assert.deepEqual(
      effects.map((e) => e.type),
      ["break", "burst", "break", "burst"],
    );
  }
});

test("a rescue arrow uses the player's ray even off-center, stays clear of controls and closes on the body", () => {
  const p = { x: 55, y: 42 },
    bounds = { left: 0, top: 0, right: 240, bottom: 180 };
  const far = { x: 555, y: 242 };
  const edge = rescuePoint(p, far, bounds, []);
  assert.equal(edge.x, 230);
  assert.equal(edge.y, 112);
  assert.equal(edge.edge, true);
  const clipped = rescuePoint(p, far, bounds, [{ left: 142, top: 62, right: 240, bottom: 180 }]);
  assert.ok(clipped.x < 142);
  assert.ok(Math.abs((clipped.x - p.x) * 0.4 - (clipped.y - p.y)) < 1);
  const near = rescuePoint(p, { x: 115, y: 42 }, bounds, []);
  assert.deepEqual([near.x, near.y, near.edge], [99, 42, false]);
  assert.equal(rescuePoint(p, p, bounds, []), undefined);
});
