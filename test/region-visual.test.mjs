import { COLOSSUS } from "../src/infected.ts";
import { charge } from "../src/charge.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { COLS, ROWS, CX, CY, Game, coord, idle, variants, equipment, GRENADE, LAUNCHER, PISTOL } from "../src/game.ts";
import { MAX_PLAYERS } from "../src/session.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";
import { Reader, Writer, diff, readRows } from "../src/regions/codec.ts";
import { Publisher, maskFor, empty, Access } from "../src/regions/interest.ts";
import { Directory, whole } from "../src/regions/layout.ts";
import { CAMERA_FIELDS, PLAYER_FIELDS, apply, changes, picture, readPicture, pointPage, playerRow, initial, valid } from "../src/regions/scene.ts";
import { VisualSender, VisualReceiver } from "../src/regions/visual.ts";
import { reading, Survey } from "../src/regions/report.ts";
import { Lab } from "./region-lab.mjs";

test("snapshots and player transfers reject ammo and defenses outside their carry limits", () => {
  const { w } = new Game();
  const p = w.players[0];
  for (const item of equipment) {
    if (!("stock" in item)) continue;
    for (const invalid of [-1, item.capacity + 1]) {
      p[item.stock] = invalid;
      assert.equal(unpackWorld(packWorld(w)), undefined, item.name);
      assert.throws(() => valid(p.id * 8, playerRow(p, 0)), /Invalid player/, item.name);
    }
    p[item.stock] = item.capacity;
  }
  assert.deepEqual(unpackWorld(packWorld(w)), w);
  valid(p.id * 8, playerRow(p, 0));
});

test("only the holder receives full inventory, the rest arrive as precise visual movement", () => {
  const send = new VisualSender(),
    recv = new VisualReceiver(1);
  const g = new Game(
    Array.from({ length: 110 }, (_, i) => i + 1),
    42,
  );
  const { w } = g;
  // During a wave the invulnerability counter advances each step.
  w.wave = 1;
  const m = { samples: {}, generations: {} };
  const visible = (p) => p.id > 1 && (w.tick < 5 || w.tick >= 17 || p.id > 20);
  let cost = 0;
  for (let t = 0; t < 80; t++) {
    w.tick++;
    for (const p of w.players) {
      m.samples[p.id] = t;
      p.x += t % 10 < 5 ? -3 : 3;
      p.walk = (p.walk + 1) % 24;
      p.face = t % 36 < 18 ? 1 : -1;
      p.inv = Math.max(0, p.inv - 1);
      if (t === 6) p.fuel = 0;
      if (t === 7) p.fuel = 89;
      if (t === 8) p.rounds = 0;
      if (t === 9) p.rounds = 11;
      if (t === 10) Object.assign(p, { barricades: 15, fortified: 11, spikes: 7, blastWalls: 3, turrets: 1 });
      if (t === 11) Object.assign(p, { barricades: 0, fortified: 0, spikes: 0, blastWalls: 0, turrets: 0 });
      if (t === 12) p.drum = 0;
      if (t === 13) p.drum = 5;
      // Armor changes even when health doesn't. Some actors walk back
      // into view wearing it, so cover both full appearances and updates.
      if (t === 13) Object.assign(p, { armor: 10, looted: 1 });
      if (t === 20) p.armor = 2;
      if (t === 25) p.armor = 0;
      if (t === 31) Object.assign(p, { armor: 30, looted: 6 });
      if (t === 45 && p.id === 7) {
        p.armor = 0;
        p.health = 0;
        p.revive = 10;
      }
      if (t === 62 && p.id === 9) p.x = coord(72);
    }
    const pages = picture(w, m);
    const row = (p) => pages.get(pointPage(p)).get(p.id * 8);
    const people = new Map(
      w.players
        .filter(visible)
        .reverse()
        .map((p) => [p.id, row(p)]),
    );
    if (t % 2) {
      const first = people.get(80);
      people.delete(80);
      people.set(80, first);
    }
    const data = send.encode(4, {
      tick: w.tick,
      wave: 1,
      rest: 0,
      me: row(w.players[0]),
      people,
      objects: new Map(),
      events: [],
    });
    if (t === 3) cost = data.length;
    recv.apply(new Reader(data.subarray(1)));
    assert.equal(recv.ack, t);
    const view = recv.snapshot();
    assert.deepEqual(view.players[0], w.players[0]);
    assert.deepEqual(
      view.players
        .slice(1)
        .map((p) => p.id)
        .sort((a, b) => a - b),
      w.players.filter(visible).map((p) => p.id),
    );
    for (const p of view.players.slice(1)) {
      assert.equal(p.ammo, 0);
      assert.equal(p.fuel, 0);
      assert.equal(p.rounds, 0);
      assert.equal(p.drum, 0);
      assert.deepEqual([p.barricades, p.fortified, p.spikes, p.blastWalls, p.turrets], [0, 0, 0, 0, 0]);
      const full = w.players[p.id - 1];
      assert.equal(p.looted, 0, "teammates' crate counts stay private");
      assert.equal(p.armor, full.health ? full.armor : undefined);
      for (const field of ["x", "y", "health", "revive", "walk", "face", "inv", "slot", "gun"])
        assert.equal(p[field], full[field]);
    }
  }
  assert.ok(cost < 160, "a steady frame for 109 moving teammates should be under 160 bytes");
});

test("only airborne steps travel to the camera and a rescue marker can change on the same frame", () => {
  const send = new VisualSender(),
    read = new VisualReceiver(1);
  const p = new Game([1], 42).w.players[0];
  p.inv = 0;
  const rescue = { id: 2, x: coord(33), y: coord(30) };
  const frame = (tick, marker) => {
    const data = send.encode(3, {
      tick,
      wave: 10,
      rest: 0,
      me: playerRow(p, tick),
      rescue: marker,
      events: [],
      objects: new Map(),
      people: new Map(),
    });
    read.apply(new Reader(data.subarray(1)));
    assert.deepEqual(read.rescue, marker);
    return data.length;
  };
  frame(1);
  const ordinary = frame(2);
  for (let age = 0; age < charge.throwSteps.length; age++) {
    p.knockback = { by: 12345, direction: 2, age };
    frame(3 + age, age % 2 ? undefined : rescue);
    assert.deepEqual(read.me.knockback, p.knockback);
  }
  p.knockback.age = charge.throwSteps.length;
  assert.equal(frame(3 + charge.throwSteps.length), ordinary);
  assert.equal(read.me.knockback, undefined);
});

test("the paused map accepts only the assigned owner's numeric report", () => {
  const l = new Lab(10);
  for (let i = 0; i < 30; i++) l.play();
  const [a, b] = l.owners;
  const q = new Survey(a.d),
    sample = reading(a);
  for (const s of [
    { ...sample, extra: "unexpected" },
    { ...sample, arrivals: NaN },
    { ...sample, shots: Infinity },
    { ...sample, copies: 19 },
  ])
    q.add(a.id, s);
  q.add(b.id, sample);
  q.add(b.id, reading(b));
  assert.equal(q.report(1, 1, 0, 5), undefined);
  q.add(a.id, sample);
  const report = q.report(1, 1, 0, 5);
  assert.equal(report.regions.length, 2);
  assert.equal(report.ownerSteps, 0);
  assert.equal(report.regions[0].id, a.id);
  assert.ok(report.regions[0].shots);
});

test("still crowds use short runs without hiding movement, departure or a new arrival", () => {
  const send = new VisualSender(),
    read = new VisualReceiver(1);
  const { w } = new Game(
    Array.from({ length: 300 }, (_, i) => i + 1),
    42,
  );
  const input = {
    tick: 1,
    wave: 1,
    rest: 0,
    me: playerRow(w.players[0], 1),
    events: [],
    objects: new Map(),
    people: new Map(w.players.slice(1).map((p) => [p.id, playerRow(p, 1)])),
  };
  function next() {
    const data = send.encode(3, input);
    read.apply(new Reader(data.subarray(1)));
    input.tick++;
    return data.length;
  }
  next();
  assert.ok(next() < 48, "an idle group should need only a few run lengths");
  const moved = input.people.get(29).slice();
  moved[0] += 2;
  input.people.set(29, moved);
  input.people.delete(58);
  input.people.set(301, playerRow(w.players[57], 1));
  assert.ok(next() < 63);
  const players = read.snapshot().players;
  assert.equal(players.length, 300);
  assert.equal(players.find((p) => p.id === 29).x, moved[0]);
  assert.ok(!players.find((p) => p.id === 58));
  assert.equal(players.at(-1).id, 301);
  const tail = send.encode(3, input);
  tail[tail.length - 3] = 255;
  assert.throws(() => read.apply(new Reader(tail.subarray(1))), /actor run/);
});

test("players outside the prediction margin stay hidden even on a shared page", () => {
  const l = new Lab(10, "split", {
    live: false,
    screen: [120, 120],
    edit(w) {
      for (const [i, x] of [35, 44, 45].entries()) {
        w.players[i].x = coord(x);
        w.players[i].y = coord(30);
      }
      assert.equal(pointPage(w.players[1]), pointPage(w.players[2]));
    },
  });
  for (let i = 0; i < 20; i++) l.play(() => idle());
  const ids = l.views.get(1).w.players.map((p) => p.id);
  assert.ok(ids.includes(1) && ids.includes(2));
  assert.ok(!ids.includes(3));
});

test("stationary players keep their full protection until the debug room countdown ends", () => {
  const lab = new Lab(80, "crowd", {
    live: false,
    edit(w) {
      w.intermission = 300;
    },
  });
  for (let i = 0; i < 80; i++) lab.play(() => idle());
  const view = lab.views.get(1).w;
  assert.equal(view.wave, 0);
  assert.ok(view.players.length > 40);
  assert.ok(view.players.every((p) => p.inv === 60));
  // These actors have a changing sample number, but their public
  // appearance should cost only a few bytes per update.
  assert.ok(lab.report().clientDown < 3);
  assert.ok(lab.recover(new Set([lab.owners[1].id])).players.every((p) => p.inv === 60));
  lab.owners[0].sector.waves.early();
  for (let i = 0; i < 30; i++) lab.play(() => idle());
  const open = lab.views.get(1).w;
  assert.equal(open.wave, 1);
  assert.ok(open.players.every((p) => p.inv > 0 && p.inv < 60));
  for (let i = 0; i < 65; i++) lab.play(() => idle());
  assert.ok(lab.views.get(1).w.players.every((p) => p.inv === 0));
});

test("actors can walk at their own clock rate, turn and slide without losing a pixel", () => {
  const send = new VisualSender(),
    read = new VisualReceiver(1);
  const { w } = new Game([1, 2], 44);
  const p = w.players[1];
  p.inv = 0;
  p.x = coord(42);
  p.y = coord(30);
  function frame() {
    // Stay in a single variable-length range for the frame header.
    const t = 1000 + ++w.tick;
    const data = send.encode(3, {
      tick: t,
      wave: 1,
      rest: 0,
      me: playerRow(w.players[0], t),
      events: [],
      objects: new Map(),
      people: new Map([[2, playerRow(p, t)]]),
    });
    read.apply(new Reader(data.subarray(1)));
    const copy = read.snapshot().players[1];
    for (const k of ["x", "y", "face", "walk"]) assert.equal(copy[k], p[k]);
    return data.length;
  }
  frame();
  const baseline = frame();
  for (const steps of [7, 3, 1, 6, 2, 4, 5])
    for (const face of [-1, 1]) {
      for (const [x, y] of [
        [0, 0],
        [3, 0],
        [-3, 0],
        [0, 3],
        [0, -3],
        [2, 2],
        [2, -2],
        [-2, 2],
        [-2, -2],
        [2, 0],
        [-2, 0],
        [0, 2],
        [0, -2],
      ]) {
        p.face = face;
        p.x += x * steps;
        p.y += y * steps;
        p.walk = (p.walk + steps) % 24;
        assert.equal(frame(), baseline, "each straight movement should cost one byte");
      }
    }
  p.x += 1;
  p.y += 7;
  p.walk = 0;
  frame();
  p.x += 100;
  p.y -= 170;
  p.walk = 23;
  frame();
});

test("a private change on a shared page reaches just the player's assigned view browser", () => {
  const d = new Directory({
    workers: [3, 4, 5],
    seats: [
      [1, 0],
      [2, 1],
      [3, 0],
      [4, 1],
      [5, 2],
    ],
    regions: [whole],
  });
  const pages = [new Map(), new Map(), new Map()],
    counts = [0, 0, 0];
  const pub = new Publisher(d, 0, (targets, stage) => {
    for (const id of targets) {
      counts[id]++;
      apply(pages[id], stage.patches);
    }
  });
  const { w } = new Game([1, 2]);
  w.walls = [];
  const [a, b] = w.players;
  a.x = b.x = coord(35);
  a.y = b.y = coord(30);
  const m = { samples: { 1: 51, 2: 14 }, generations: { 1: 4 } };
  let prev = new Map();
  function commit() {
    const next = picture(w, m);
    pub.commit({ tick: w.tick, patches: changes(next, prev), events: [] }, next, w.wave, w.intermission);
    prev = next;
    w.tick++;
  }
  const wholeView = maskFor(whole);
  pub.subscribe(0, wholeView);
  pub.subscribe(1, wholeView);
  commit();
  pub.subscribe(2, wholeView);
  function verify() {
    for (const [id, rows] of pages.entries())
      for (const p of [a, b]) {
        const row = rows.get(pointPage(p)).get(p.id * 8);
        const assigned = id === d.seats.get(p.id);
        assert.equal(row[0], p.x);
        assert.equal(row[18], m.generations[p.id] ?? 0);
        assert.equal(row[3], assigned ? m.samples[p.id] : -1);
        assert.equal(row[7], assigned ? p.cool : 0);
        assert.equal(row[10], assigned ? p.ammo : 0);
        assert.equal(row[16], assigned ? p.kills : 0);
      }
  }
  verify();
  counts.fill(0);
  m.samples[1]++;
  a.ammo--;
  a.cool++;
  a.kills++;
  commit();
  assert.deepEqual(counts, [1, 0, 0]);
  verify();
  a.x += 3;
  b.x -= 12;
  commit();
  assert.deepEqual(counts, [2, 1, 1]);
  verify();
  pub.subscribe(1, empty());
  b.ammo -= 5;
  m.samples[2] += 7;
  commit();
  pub.subscribe(1, wholeView);
  verify();
  // Spectator updates never overwrite the private rows used to recover.
  assert.equal(prev.get(pointPage(a)).get(8)[10], a.ammo);
});

test("a teammate stays visible while crossing in both directions, including the gap between owners", () => {
  const lab = new Lab(10, "split", {
    rtt: 4,
    live: false,
    edit(w) {
      w.walls = [];
      Object.assign(w.players[0], { x: coord(CX - 5), y: coord(CY) });
      Object.assign(w.players[1], { x: coord(CX - 3), y: coord(CY + 1) });
    },
  });
  let gaps = 0,
    east = false,
    returned = false;
  for (let i = 0; i < 70; i++) {
    lab.play((id, t) => (id === 1 ? { ...idle(), dx: t > 23 ? -1 : 1 } : idle()));
    const owners = lab.owners.filter((o) => o.sector.w.players.some((p) => p.id === 1));
    if (!owners.length) gaps++;
    assert.ok(owners.length <= 1);
    if (i < 9) continue;
    const seen = lab.views.get(2).w.players.filter((p) => p.id === 1);
    assert.equal(seen.length, 1, "disappeared at step " + i);
    if (seen[0].x > coord(CX - 3)) east = true;
    if (east && seen[0].x < coord(CX - 5)) returned = true;
  }
  assert.ok(gaps && east && returned);
});

test("a missing border pose has a time limit and expires immediately outside the view", () => {
  const sender = new VisualSender(),
    receiver = new VisualReceiver(1);
  const w = new Game([1, 2], 72).w;
  const row = playerRow(w.players[1], 0);
  let t = 0;
  function show(visible, near = true) {
    const b = sender.encode(3, {
      tick: ++t,
      wave: 1,
      rest: 0,
      me: playerRow(w.players[0], t),
      people: new Map(visible ? [[2, row]] : []),
      objects: new Map(),
      events: [],
      atBorder: () => near,
    });
    receiver.apply(new Reader(b.subarray(1)));
    return receiver.snapshot().players.length;
  }
  assert.equal(show(true), 2);
  for (let i = 0; i < 8; i++) assert.equal(show(false), 2);
  assert.equal(show(false), 1);
  assert.equal(show(true), 2);
  assert.equal(show(false), 2);
  assert.equal(show(false, false), 1);
});

test("the short starting state is lossless for every zombie variant and falls back after a hit", () => {
  const before = new Map(),
    active = new Map();
  for (const [kind, type] of variants.entries()) {
    const cell = kind === COLOSSUS ? 42 + 30 * COLS : kind ? COLS * ROWS - 1 : 0;
    const fresh = [cell, cell, -30, 3540 + kind, type.hp, 0, kind];
    before.set((kind + 1) * 8 + 1, fresh);
    active.set((kind + 1) * 8 + 1, [
      kind === COLOSSUS ? cell - 2 : cell ? cell - 1 : 1,
      cell,
      3540 + kind,
      3540 + kind + type.stepTicks,
      1,
      3543,
      kind,
    ]);
  }
  const compact = new Writer(),
    plain = new Writer(),
    decoded = new Map();
  diff(compact, before, undefined, initial);
  diff(plain, before);
  assert.ok(compact.length < plain.length * 0.7);
  assert.throws(() => readRows(compact.done(), new Map()), /delta/);
  readRows(compact.done(), decoded, valid, false, initial);
  assert.deepEqual(decoded, before);
  const move = new Writer(),
    freshView = new Writer();
  diff(move, active, before, initial);
  readRows(move.done(), decoded, valid, true, initial);
  assert.deepEqual(decoded, active);
  diff(freshView, active, undefined, initial);
  decoded.clear();
  readRows(freshView.done(), decoded, valid, true, initial);
  assert.deepEqual(decoded, active);
  for (const [key, packed] of [
    [8, 0],
    [9, 7],
    [9, COLS * ROWS * 8],
  ]) {
    assert.throws(() =>
      readRows(new Writer().uint(key).byte(3).uint(packed).int(5).done(), new Map(), valid, false, initial),
    );
  }
});

test("changes to health, protection, equipment and reviving combine with a walk or a stop", () => {
  const send = new VisualSender(),
    read = new VisualReceiver(1);
  const { w } = new Game([1, 2], 55);
  const [me, other] = w.players;
  let frames = 0;
  for (let i = 0; i < 96; i++) {
    const tick = 100 + i;
    if (i & 1) other.health = 95 - (i % 10);
    if (i & 2) other.inv = (i * 17) % 40;
    if (i & 4) other.slot = other.slot === GRENADE ? PISTOL : GRENADE;
    if (i & 8) other.revive = (other.revive + 1) % 29;
    if (i % 3) {
      other.walk = (other.walk + 1) % 24;
      other.x += i % 5 ? 3 : -2;
    }
    const bytes = send.encode(3, {
      tick,
      wave: 1,
      rest: 0,
      me: playerRow(me, tick),
      events: [],
      objects: new Map(),
      people: new Map([[2, playerRow(other, tick)]]),
    });
    read.apply(new Reader(bytes.subarray(1)));
    const copy = read.snapshot().players[1];
    for (const key of ["x", "y", "health", "inv", "revive", "slot", "gun", "walk"])
      assert.equal(copy[key], other[key]);
    frames++;
  }
  assert.equal(frames, 96);
});

test("slow-route cameras request two more tiles and then return to the ordinary view", () => {
  const screen = [120, 120];
  const l = new Lab(10, "split", {
    live: false,
    screen,
    edit(w) {
      for (const [i, x] of [35, 44, 45, 46, 47].entries()) {
        w.players[i].x = coord(x);
        w.players[i].y = coord(30);
      }
    },
  });
  const calls = l.clients.get(1).stats.traffic;
  function see(wide) {
    screen[2] = wide;
    for (let i = 0; i < 18; i++) l.play(() => idle());
    return l.views
      .get(1)
      .w.players.filter((p) => p.id <= 5)
      .map((p) => p.id)
      .sort();
  }
  assert.deepEqual(see(false), [1, 2]);
  assert.equal(calls[2], 5);
  assert.deepEqual(see(true), [1, 2, 3, 4]);
  assert.equal(calls[2], 10);
  assert.deepEqual(see(false), [1, 2]);
  assert.equal(calls[2], 15);
});

test("every variant and direction saves the exact tile, previous tile and deadlines", () => {
  const id = 9;
  const encode = (before, after) => {
    const bytes = new Writer();
    diff(bytes, new Map([[id, after]]), before && new Map([[id, before]]), initial);
    for (const mutate of [true, false]) {
      const rows = new Map(before ? [[id, before.slice()]] : []);
      const old = rows.get(id);
      readRows(bytes.done(), rows, valid, mutate, initial);
      assert.deepEqual(rows.get(id), after);
      if (!mutate) assert.deepEqual(old, before);
    }
    return bytes.length;
  };
  for (const [kind, type] of variants.entries()) {
    const t = 20000 + kind;
    const cell = 42 + 30 * COLS;
    const before = [cell, cell, -30, t, type.hp, 0, kind];
    const due = t + type.stepTicks;
    assert.equal(encode(before, [cell, cell, -30, due, type.hp, 0, kind]), 2);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const next = cell + (dx + COLS * dy) * (kind === COLOSSUS ? 2 : 1);
        const after = [next, cell, t, due, type.hp, 0, kind];
        assert.equal(encode(before, after), 2);
        assert.ok(encode(undefined, after) < 10);
        assert.ok(encode(before, [next, cell, t + 1, due, type.hp, 0, kind]) > 2);
        assert.ok(encode(before, [next, cell, t, due + 1, type.hp, 0, kind]) > 2);
        assert.ok(encode(before, [next, cell, t, due, type.hp, t + 3, kind]) > 2);
        if (type.hp > 1) assert.ok(encode(before, [next, cell, t, due, type.hp - 1, t + 3, kind]) > 2);
      }
    if (kind === COLOSSUS) {
      assert.throws(() => encode(before, [cell + 1, cell, t, due, type.hp, 0, kind]), /Invalid zombie/);
      continue;
    }
    // Crossing a row is not a one-tile horizontal step.
    assert.ok(
      encode([COLS - 1, COLS - 1, -30, t, type.hp, 0, kind], [COLS, COLS - 1, t, due, type.hp, 0, kind]) > 2,
    );
  }
  const rows = new Map([[id, [0, 0, -30, 10, 1, 0, 0]]]);
  for (const bytes of [
    [9, 7],
    [9, 25],
    [8, 5],
    [9, 5, 9, 25],
  ])
    assert.throws(() => readRows(Uint8Array.from(bytes), structuredClone(rows), valid, false, initial));
  assert.throws(() => readRows(Uint8Array.of(id, 5), rows), /delta/);
});

test("a full player row keeps changed defenses and knockback in the same update", () => {
  const { w } = new Game();
  const p = w.players[0];
  const id = p.id * 8;
  const rows = new Map();
  p.knockback = { by: 52, direction: 2, age: 0 };
  for (const n of [0, 1, 2]) {
    p.knockback.age = n;
    p.blastWalls = 2 - n;
    p.turrets = n;
    p.snares = 3 - n;
    p.fortified = n;
    const row = playerRow(p, w.tick);
    const out = new Writer();
    diff(out, new Map([[id, row]]), rows, initial);
    readRows(out.done(), rows, valid, false, initial);
    assert.deepEqual(rows.get(id), row);
  }
});

test("public player pages retain border generation and facing without dropping any private changes", () => {
  const id = 8,
    encode = (a, b) => {
      const w = new Writer(),
        rows = new Map(a ? [[id, a.slice()]] : []);
      diff(w, new Map([[id, b]]), rows, initial);
      readRows(w.done(), rows, valid, false, initial);
      assert.deepEqual(rows.get(id), b);
      return w.length;
    };
  const before = [
    345, 75, 23, -1, 1, 87, 321, 0, 1, 1, 0, 0, 0, 0, 0, 3, 0, -1, 145, ...Array(PLAYER_FIELDS - 19).fill(0),
  ];
  assert.ok(encode(undefined, before) < 18);
  for (const face of [-1, 1])
    for (const dx of [-3, 0, 3])
      for (const n of [1, 2, 7]) {
        const after = before.slice();
        after[0] += dx * n;
        after[1] += dx === 0 ? n * 3 : 0;
        after[2] = (after[2] + n) % 24;
        after[4] = face;
        assert.ok(encode(before, after) <= 3);
        for (const k of [3, 7, 10, 11, 12, 13, 14, 16, 17, ...Array.from({ length: PLAYER_FIELDS - 19 }, (_, i) => 19 + i)]) {
          const privateRow = after.slice();
          const supply = (k >= 10 && k <= 14) || k === 19 || (k >= 23 && k < CAMERA_FIELDS);
          privateRow[k] = supply ? 1 : k === CAMERA_FIELDS ? 10 : 501;
          assert.ok(encode(undefined, privateRow) > 18);
          encode(before, privateRow);
          encode(privateRow, after);
        }
      }
  const turn = before.slice();
  turn[4] = -1;
  assert.equal(encode(before, turn), 2);
  const rows = new Map([[id, before]]);
  assert.throws(
    () => readRows(new Writer().uint(id).uint(453).done(), rows, valid, false, initial),
    /stride/,
  );
});

test("a chain that clears hundreds of zombies sends survivors and keeps the next camera delta valid", () => {
  const send = new VisualSender(),
    receive = new VisualReceiver(1);
  const [a, b] = new Game([1, 2], 44).w.players;
  const objects = new Map();
  for (let i = 1; i <= 265; i++) objects.set(i * 8 + 1, [i + 200, i + 200, -30, 100, 1, 0, 0]);
  const frame = (tick) => {
    const bytes = send.encode(3, {
      tick,
      people: new Map([[2, playerRow(b, tick)]]),
      objects,
      me: playerRow(a, tick),
      wave: 8,
      rest: 0,
      events: [],
    });
    receive.apply(new Reader(bytes.subarray(1)));
    const pic = receive.snapshot();
    assert.equal(pic.zombies.length, objects.size);
    assert.deepEqual(
      pic.players.map((p) => p.x),
      [a.x, b.x],
    );
    return bytes.length;
  };
  assert.ok(frame(1) > 1000);
  for (let i = 1; i <= 264; i++) objects.delete(i * 8 + 1);
  a.x += 3;
  b.x -= 3;
  assert.ok(frame(2) < 100, "one survivor fits in a short packet");
  assert.equal(receive.snapshot().zombies[0].id, 265);
  objects.set(265 * 8 + 1, [466, 465, 3, 111, 1, 0, 0]);
  frame(3);
  assert.equal(receive.snapshot().zombies[0].x, 466 % COLS);
  objects.clear();
  frame(4);
});

test("cleared pages also reach subscribers with no personal edits", () => {
  const d = new Directory({
    workers: [1, 2],
    seats: [
      [1, 0],
      [2, 1],
    ],
    regions: [whole],
  });
  const pages = [new Map(), new Map()];
  const pub = new Publisher(d, 0, (targets, s) => {
    for (const t of targets) apply(pages[t], s.patches);
  });
  for (const id of [0, 1]) pub.subscribe(id, maskFor(whole));
  const rows = new Map();
  for (let i = 1; i <= 36; i++) rows.set(i * 8 + 1, [i, i, -30, 100, 1, 0, 0]);
  const before = new Map([[0, rows]]);
  pub.commit({ tick: 1, events: [], patches: changes(before, new Map()) }, before, 8, 0);
  for (const p of pages) assert.deepEqual(p, before);
  const empty = new Map(),
    patches = changes(empty, before);
  assert.deepEqual(patches, [{ page: 0, full: true, data: new Uint8Array(0) }]);
  pub.commit({ tick: 2, events: [], patches }, empty, 8, 0);
  for (const p of pages) assert.equal(p.size, 0);
});

test("ten thousand changing actor and object IDs leave only the current camera in memory", () => {
  const sender = new VisualSender(),
    receiver = new VisualReceiver(1);
  const [p] = new Game([1], 223).w.players;
  const me = playerRow(p, 0);
  let saved, frozen;
  for (let tick = 1; tick <= 520; tick++) {
    const { people, objects } = sender.collect();
    const entries = 24 + (tick % 37);
    const ids = [];
    for (let j = 0; j < entries; j++) {
      const id = tick * 20 + j + 2;
      ids.push(id);
      const row = me.slice();
      row[0] += j;
      row[18] = tick;
      assert.equal(people.get(id), undefined);
      people.set(id, row);
      assert.equal(people.get(id)[18], tick);
      const obj = id * 8 + 1,
        cell = 200 + j;
      objects.set(obj, [cell, cell, -30, 97, 1, 0, 0]);
      // A second view of a crossing mob can arrive in the same frame.
      objects.set(obj, [cell, cell, -30, 100, 1, 0, 0]);
    }
    if (tick % 7 < 2) continue;
    const packet = sender.encode(3, { tick, people, objects, me, wave: 1, rest: 0, events: [] });
    receiver.apply(new Reader(packet.subarray(1)));
    const picture = receiver.snapshot();
    if (!saved) {
      saved = picture;
      frozen = structuredClone(picture);
    }
    assert.deepEqual(
      picture.players.slice(1).map((p) => p.id),
      ids,
    );
    assert.deepEqual(
      picture.zombies.map((z) => z.id),
      ids,
    );
    assert.ok(picture.zombies.every((z) => z.delay === 100 - tick));
    for (const table of [people, objects]) {
      assert.equal(table.entries.size, entries);
      assert.equal(table.list.length, entries);
    }
  }
  assert.deepEqual(saved, frozen);
});

test("a quiet neighboring area cannot restart the same movement, hit flash or projectile", () => {
  const d = new Directory({
    workers: [2, 3],
    regions: [
      { ...whole, right: 42 },
      { ...whole, left: 42 },
    ],
    seats: [
      [1, 0],
      [2, 0],
      [3, 1],
    ],
  });
  const recv = new VisualReceiver(1),
    packets = [];
  const access = new Access(d, 0, {
    request() {},
    deliver(id, encode) {
      const b = encode(3);
      packets.push(b.length);
      recv.apply(new Reader(b.subarray(1)));
    },
  });
  const w = new Game([1], 435).w;
  const p = w.players[0];
  p.x = coord(41);
  p.y = coord(30);
  access.locate(1, 0, 0, p.x, p.y);
  const cell = 30 * COLS + 42,
    x = coord(42),
    y = coord(30);
  const me = new Map([[pointPage(p), new Map([[8, playerRow(p, 105)]])]]);
  const obs = new Map([
    [
      pointPage({ x, y }),
      new Map([
        [9, [cell, cell + 1, 99, 119, 1, 102, 0]],
        [cell * 8 + 3, [130]],
        [5, [2, x, y, x + 12, y + 12, 130, 99]],
        [4, [2, x, y, x + 12, y + 12, 141, GRENADE]],
      ]),
    ],
  ]);
  function send(area, tick, rows) {
    access.receive({
      area,
      tick,
      wave: 1,
      rest: 0,
      patches: rows ? changes(rows, new Map()).map((p) => ({ ...p, full: true })) : [],
      events: [],
    });
  }
  send(1, 100, obs);
  for (let t = 105; t <= 114; t++) {
    send(0, t, t === 105 ? me : undefined);
    access.flush();
    const s = recv.snapshot();
    assert.equal(s.zombies[0].moved, 104);
    assert.equal(s.zombies[0].hit, Math.max(0, 107 - t));
    assert.equal(s.rockets[0].start, 104);
    assert.equal(s.rockets[0].end, 135);
    assert.equal(s.grenades[0].end, 146);
    assert.equal(s.crates[0].end, 135);
  }
  assert.equal(packets.length, 10);
  assert.ok(packets.slice(1).every((n) => n < 35));
});

test("a camera cannot accidentally adopt another viewer's private delta history", () => {
  const send = new VisualSender(),
    other = new VisualSender();
  const me = playerRow(new Game([1], 435).w.players[0], 0);
  const c = { me, tick: 1, wave: 1, rest: 0, events: [], ...send.collect() };
  assert.throws(() => other.encode(3, c), /another camera/);
  const receipt = new VisualReceiver(1);
  receipt.apply(new Reader(send.encode(3, c).subarray(1)));
  assert.equal(receipt.me.id, 1);
});

test("crossing to a slower clock keeps the camera moving and preserves real time left on the player", () => {
  const d = new Directory({
    workers: [2, 3],
    regions: [
      { ...whole, right: 42 },
      { ...whole, left: 42 },
    ],
    seats: [
      [1, 0],
      [2, 0],
      [3, 1],
    ],
  });
  const recv = new VisualReceiver(1);
  const access = new Access(d, 0, {
    request() {},
    deliver(id, encode) {
      recv.apply(new Reader(encode(3).subarray(1)));
    },
  });
  const [p] = new Game([1], 435).w.players;
  p.y = coord(30);
  function travel(area, t, generation, inv, rapid) {
    p.x = coord(41 + area);
    p.inv = inv;
    p.rapid = rapid;
    access.locate(1, area, generation, p.x, p.y);
    // The location may arrive before the first matching page.
    access.flush();
    const a = playerRow(p, t, generation, generation);
    const other = p.x + 12;
    const page = new Map([
      [8, a],
      [3 * 8 + 5, [1, p.x, p.y, other, p.y, t + 12, t - 2]],
    ]);
    const rows = new Map([[pointPage(p), page]]);
    access.receive({
      area,
      tick: t,
      wave: 1,
      rest: 0,
      patches: changes(rows, new Map()).map((mod) => ({ ...mod, full: true })),
      events: [],
    });
    access.flush();
    const picture = recv.snapshot();
    assert.equal(recv.me.inv, inv);
    assert.equal(recv.me.rapid, rapid);
    assert.equal(a[6], inv ? t + inv : 0, "the shared area image must stay on the original clock");
    assert.equal(picture.rockets.find((r) => r.x === p.x).end, recv.tick + 12);
    return recv.tick;
  }
  assert.equal(travel(0, 100, 0, 10, 40), 100);
  assert.equal(travel(1, 80, 1, 9, 39), 100);
  assert.equal(travel(1, 82, 1, 7, 37), 102);
  assert.equal(travel(1, 90, 1, 0, 29), 110);
  assert.equal(travel(0, 115, 2, 0, 25), 115);
});

test("a teammate's changing pose does not restart the same protection timer while clocks drift", () => {
  const sender = new VisualSender(),
    recv = new VisualReceiver(1);
  const [p, q] = new Game([1, 2], 435).w.players;
  q.inv = 18;
  for (let t = 0; t < 25; t++) {
    const tick = 110 + t;
    const { people, objects } = sender.collect();
    const a = playerRow(q, 100);
    a[0] += t;
    people.set(2, a, 10 + Math.floor(t / 2));
    const b = sender.encode(3, {
      tick,
      people,
      objects,
      me: playerRow(p, tick),
      wave: 1,
      rest: 0,
      events: [],
    });
    recv.apply(new Reader(b.subarray(1)));
    const teammate = recv.snapshot().players.find((p) => p.id === 2);
    assert.equal(teammate.inv, Math.max(0, 18 - t));
    assert.equal(teammate.x, q.x + t);
  }
});

test("a row delta carries every field beyond the 32-bit boundary", () => {
  const before = Array(52).fill(0);
  for (const fields of [[31], [32], [51], [0, 30, 31, 32, 51], [...before.keys()]]) {
    const after = before.map((_, i) => fields.includes(i) ? i + 1 : 0);
    const rows = new Map([[8, before]]);
    const w = new Writer();
    diff(w, new Map([[8, after]]), rows, initial);
    readRows(w.done(), rows, undefined, false, initial);
    assert.deepEqual(rows.get(8), after);
  }
});

test("a full room can have six hand grenades and three launched rounds per player in flight", () => {
  const g = new Game(Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1));
  Object.assign(g.w, { wave: 16, spawning: 1, countdown: 99 });
  const input = { ...idle(), slot: LAUNCHER, ax: 120, action: 3, fire: 1 };
  const frame = {};
  for (const p of g.w.players) {
    p.rapid = 30;
    frame[p.id] = input;
  }
  for (let i = 0; i < 9; i++) {
    if (i === 6) input.action = 0;
    g.step(frame);
  }
  assert.equal(g.w.grenades.length, MAX_PLAYERS * 9);
  const pages = new Map();
  apply(pages, changes(picture(g.w, { samples: {}, generations: {} }), new Map()));
  const view = readPicture(pages, g.w.tick);
  assert.equal(view.grenades.filter((a) => a.kind === GRENADE).length, MAX_PLAYERS * 6);
  assert.equal(view.grenades.filter((a) => a.kind === LAUNCHER).length, MAX_PLAYERS * 3);
  assert.ok(view.players.every(p => p.drum === 3 && !p.grenades));
});
