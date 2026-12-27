import { LASHER, COLOSSUS } from "../src/infected.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { COLS, ROWS, W, H, coord, grid } from "../src/grid.ts";
import { Game, GORE, idle, BARRICADE, UZI, GRENADE, FLAMETHROWER, SNIPER, LAUNCHER, TURRET } from "../src/game.ts";
import { props } from "../src/props.ts";
import { readEvent, writeEvent } from "../src/regions/scene.ts";
import { Reader, Writer } from "../src/regions/codec.ts";
import { readLetters, writeLetters } from "../src/regions/events.ts";

const box = props.find((p) => p.type === "crates");

function examples() {
  const g = new Game([1, 2], 44);
  g.w.wave = 7;
  g.startWave();
  const p = { ...g.w.players[1], rapid: 0, inv: 10, lastBite: 10, looted: 5, armor: 10 },
    z = { ...g.w.zombies.at(-1), moved: -4 };
  const cell = grid(p.x) + COLS * grid(p.y);
  const x = coord(42),
    y = coord(30),
    who = 2;
  const project = { x: COLS - 2, y: ROWS - 2, kind: BARRICADE, who };
  const tile = project.x + project.y * COLS;
  const hit = { who, tx: x - 25, ty: y + 31 };
  const c = { ...idle(), ax: 25, ay: -36, slot: BARRICADE, action: 1 };
  const aim = { who, ux: -Math.sqrt(0.5), uy: Math.sqrt(0.5), gun: UZI };
  return [
    { k: "propHit", id: box.id, gun: UZI, who },
    { k: "opened", id: box.id },
    { k: "arrive", p, back: 0, held: cell, sample: 65535, generation: 401, wave: 7, rest: false },
    { k: "arrive", p: g.w.players[0], held: cell, generation: 51, wave: 7, rest: true },
    { k: "zombie", z, back: 3, age: 3, stamps: [1835, 65536] },
    { k: "zombie", z, age: 0 },
    {
      k: "zombie",
      z: {
        ...z,
        kind: COLOSSUS,
        x: 42,
        y: 30,
        charge: { phase: "rush", target: 46 + 30 * COLS, pierced: true },
      },
      age: 2,
    },
    { k: "zombie", z: { ...z, kind: COLOSSUS, x: 42, y: 30 }, age: 0 },
    { k: "crash", at: 42 + 30 * COLS, by: z.id, stride: 2 * (COLS - 1) },
    { k: "crash", at: 42 + 30 * COLS, by: z.id, stride: -2 * (COLS + 1) },
    { k: "crash", at: 41 + 30 * COLS, by: z.id, stride: 0 },
    { k: "crash", at: 42 + 30 * COLS, by: z.id, stride: -2 * COLS },
    {
      k: "arrive",
      p: { ...p, knockback: { by: z.id, direction: 7, age: 2 } },
      held: cell,
      generation: 51,
      wave: 10,
      rest: false,
    },
    { k: "free", cell, actor: -2 },
    { k: "rocket", r: { ...hit, x, y, start: -1, end: 23 }, tick: 7 },
    { k: "ray", ray: { ...aim, x, y, start: 12.12345, end: 336.12545678, left: 1, skip: [] } },
    { k: "ray", ray: { ...aim, gun: SNIPER, x, y, start: 72, end: 480, left: 5, skip: [8, 201, 539] } },
    { k: "impact", z: z.id, x: project.x, y: project.y, ...aim },
    { k: "turret", z: z.id, x: project.x, y: project.y, who },
    { k: "flame", flame: { who, x, y, ux: aim.ux, uy: aim.uy, friendlyFire: true } },
    { k: "blast", token: 33, hit, kind: GRENADE, friendlyFire: true },
    { k: "blast", token: 35, hit, kind: LAUNCHER, friendlyFire: true },
    { k: "blast", token: 34, hit, kind: GORE, friendlyFire: false },
    ...[
      { k: "credit", n: 1 },
      { k: "pickup", x, y },
      { k: "bite", x, y, damage: 14 },
      { k: "bite", x, y, damage: 12, kind: LASHER },
      { k: "bite", x, y, damage: 42, kind: COLOSSUS },
      { k: "error", msg: "Space blocked" },
    ].map((gift) => ({ k: "award", gift, who })),
    { k: "spawn", who, left: 100 },
    { k: "offer", cell, lucky: true, tier: 2 },
    { k: "drop", cell, tier: 1 },
    { k: "spent", cell },
    { k: "claim", who, x, y, cell, expires: 935 },
    { k: "construct", who, x, y, reserved: BARRICADE, c },
    { k: "construct", who, x, y, reserved: 0, c: { ...c, action: 2, sample: 0 } },
    { k: "pack" },
    { k: "award", who, gift: { k: "refund", kind: BARRICADE } },
    { k: "edge", tile, wall: { ...project, hp: 3, pressure: 4, fuse: 0 } },
    { k: "edge", tile },
    { k: "strike", tile, force: 20 },
    { k: "count", report: { kills: 678, down: 2, users: 13, focus: -1, busy: 1234, space: 56 } },
    { k: "budget", wave: 8, peak: 19, next: 3021, count: 31, ordinal: 200, fresh: true },
    { k: "rehome", next: 32, count: 31, ordinal: 200, wave: 8, hops: 150, slots: 12 },
    { k: "drain", revision: 89 },
    { k: "ready", revision: 89 },
    { k: "check", check: 3, count: 27 },
    { k: "checked", check: 3, down: false },
    { k: "end" },
  ].map((op, i) => ({ from: 2, to: 17, seq: 120 + i, phase: 14, op }));
}

test("all actions keep their exact values through delivery and backup encoding", () => {
  const examplesIn = examples();
  for (const direct of [true, false]) {
    const b = new Writer(4);
    writeLetters(b, examplesIn, direct);
    const bytes = b.done();
    assert.ok(bytes.length < JSON.stringify(examplesIn).length * 0.25);
    const read = (data) => {
      const r = new Reader(data);
      const result = direct ? readLetters(r, 2, 17) : readLetters(r);
      r.end();
      return result;
    };
    assert.deepEqual(read(bytes), examplesIn);
    for (let i = 0; i < bytes.length; i++) assert.throws(() => read(bytes.subarray(0, i)));
  }
});
test("reject malformed directions, excessive batches, unknown actions and wrong routes", () => {
  assert.throws(() => readLetters(new Reader(new Writer().uint(10001).done())));
  assert.throws(() => readLetters(new Reader(Uint8Array.from([1, 0, 1, 1, 1, 255]))));
  assert.throws(() => readLetters(new Reader(Uint8Array.from([1, 10, 10, 1, 1, 0]))));
  const trace = examples().find((e) => e.op.k === "ray");
  trace.op.ray.ux = 5;
  const b = new Writer();
  writeLetters(b, [trace]);
  assert.throws(() => readLetters(new Reader(b.done())));
  assert.throws(() => new Writer().float(Infinity));
  assert.throws(() => new Reader(new Uint8Array(8).fill(255)).float());
});

test("construction messages can only reserve or return one defense", () => {
  for (const action of [1, 2]) {
    const request = examples().find((e) => e.op.k === "construct");
    request.op.c.action = action;
    request.op.reserved = action === 1 ? UZI : BARRICADE;
    const b = new Writer();
    writeLetters(b, [request]);
    assert.throws(() => readLetters(new Reader(b.done())), /defense reservation/);
  }
  const refund = examples().find((e) => e.op.gift?.k === "refund");
  refund.op.gift.kind = GRENADE;
  const b = new Writer();
  writeLetters(b, [refund]);
  assert.throws(() => readLetters(new Reader(b.done())), /defense refund/);
});

test("piercing shots cannot claim extra hits across a border", () => {
  for (const [gun, left, skip] of [
    [SNIPER, 9, []],
    [SNIPER, 7, [1, 2]],
    [UZI, 3, []],
  ]) {
    const trace = examples().find((e) => e.op.k === "ray");
    Object.assign(trace.op.ray, { gun, left, skip });
    const b = new Writer();
    writeLetters(b, [trace]);
    assert.throws(() => readLetters(new Reader(b.done())));
  }
});

test("frequent camera events keep their exact pixels, source and kind in both formats", () => {
  function check(event, bytes) {
    const w = new Writer();
    writeEvent(w, event);
    const r = new Reader(w.done()),
      got = readEvent(r);
    r.end();
    if (bytes) assert.equal(w.length, bytes);
    const expect = { ...event };
    for (const k of ["x", "y", "tx", "ty"]) if (k in event) expect[k] = Math.round(event[k]);
    assert.deepEqual(got, expect);
    assert.throws(() => readEvent(new Reader(w.done().subarray(0, w.length - 1))));
  }
  check({ type: "chip", x: box.cx, y: box.cy });
  check({ type: "shatter", x: box.cx, y: box.cy });
  for (const kind of [0, LASHER, 6])
    check({ type: "turretStrike", x: coord(43), y: coord(30), tx: coord(42), ty: coord(30), kind });
  check({ type: "fire", x: 25, y: 225, tx: 167, ty: 205, who: 19, gun: LAUNCHER });
  for (const gun of [0, 1, 5, 7, 9, FLAMETHROWER, SNIPER, TURRET]) {
    for (const [x, y, dx, dy] of [
      [0, 0, -512, 511],
      [W - 1, H - 1, 381, -360],
      [1024, 1023, -300, -70],
      [1023, 1024, 140, 50],
      [277, 575, 90.4, 184.6],
      [512, 256, -255.5, -100.01],
    ]) {
      const event = { type: "fire", x, y, tx: x + dx, ty: y + dy, who: 1000, gun };
      check(event, 8);
      check({ ...event, pellet: true }, gun === TURRET ? undefined : 8);
      check({ ...event, who: 0xffffffff });
      check({ ...event, tx: x + 740 });
      check({ ...event, who: 0xffffffff, msg: "Long range" });
    }
  }
  for (const type of ["hit", "kill"])
    for (let kind = 0; kind < 7; kind++) {
      const event = { type, x: coord(83), y: coord(59), who: 41, kind };
      check(event, 4);
      check({ ...event, x: coord(COLS - 2), y: coord(ROWS - 2) }, 5);
      check({ ...event, burst: { who: 41, tx: 112, ty: 230 } });
      check({ ...event, x: coord(83) + 1 });
      check({ ...event, y: coord(0), msg: "Hit" });
      check({ type, x: coord(0), y: coord(0), kind }, 3);
    }
  for (const type of ["ouch", "down"]) {
    const bite = { type, who: 2, x: coord(43), y: coord(30), tx: coord(40), ty: coord(30) };
    check(bite, 10);
    check({ ...bite, kind: LASHER }, 10);
    check({ ...bite, kind: LASHER, armor: "break" }, 11);
    check({ type, who: 2, x: coord(43), y: coord(30), kind: COLOSSUS }, 6);
  }
  for (const armor of ["block", "depleted"])
    check({ type: "ouch", who: 2, x: coord(3), y: coord(5), armor });
  for (const armor of ["upgrade", "repair"])
    check({ type: "pickup", who: 2, x: coord(3), y: coord(5), armor, msg: "+Ammo" });
  check({ type: "windup", x: 492, y: 372 }, 3);
  check({ type: "crash", x: 504, y: 372 }, 3);
  check({ type: "slam", x: coord(42), y: coord(35) }, 3);
  check({ type: "kill", x: 516, y: 348, who: 12, kind: 7 });
  check({ type: "down", x: 516, y: 348, tx: 510, ty: 354, who: 12 });
  assert.throws(() => readEvent(new Reader(new Uint8Array([0x6e, 5]))), /Short frame/);
  assert.throws(() => readEvent(new Reader(new Uint8Array([0x57, 5]))), /hit/);
  assert.throws(() => readEvent(new Reader(new Uint8Array([0x6f, 0x45]))), /extension/);
});
