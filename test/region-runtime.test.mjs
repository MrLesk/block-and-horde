import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  FORTIFIED,
  COLS,
  ROWS,
  CX,
  CY,
  coord,
  grid,
  GRENADE,
  S,
  waveBudget,
  idle,
  ACTIVE_LIMIT,
  BARRICADE,
  TURRET,
  equipment,
  KILLS_PER_BARRICADE,
} from "../src/game.ts";
import { COLOSSUS } from "../src/infected.ts";
import { Prediction } from "../src/prediction.ts";
import { Packets } from "../src/regions/links.ts";
import { Lab } from "./region-lab.mjs";

test("data channel framing joins short records and preserves a large initial view", () => {
  const send = new Packets(),
    recv = new Packets();
  const values = [1, 3, 200, 13996, 13999, 55307, 4, 302, 128000, 18].map((n, i) =>
    new Uint8Array(n).fill(i + 1),
  );
  for (const v of values) send.push(v);
  const out = [];
  send.flush((frame) => {
    assert.ok(frame.length <= 14000);
    recv.unpack(frame, (value) => out.push(value));
  });
  assert.equal(send.bytes, 0);
  assert.deepEqual(out, values);
  assert.throws(() => recv.unpack(new Uint8Array([252, 0]), () => {}));
  assert.throws(() => recv.unpack(new Uint8Array([0, 5, 0]), () => {}));
});

test("single game messages need no extra buffer and cannot interrupt a partial message", () => {
  const send = new Packets(),
    recv = new Packets();
  const cmd = new Uint8Array([1, 0, 1, 2, 3, 4, 5, 6, 7]);
  send.push(cmd);
  send.flush((frame) => {
    assert.equal(frame, cmd);
    recv.unpack(frame, (decoded) => assert.equal(decoded, cmd));
  });
  const control = new Uint8Array([254, 0, 0, 0, 0]);
  send.push(control);
  send.flush((frame) => {
    assert.equal(frame[0], 0);
    recv.unpack(frame, (decoded) => assert.deepEqual(decoded, control));
  });
  recv.unpack(new Uint8Array([251, 8]), () => assert.fail());
  assert.throws(() => recv.unpack(cmd, () => assert.fail()), /Incomplete/);
  recv.unpack(new Uint8Array([252, 7]), (value) => assert.deepEqual([...value], [8, 7]));
});

test("a camera can predict movement but cannot step an incomplete world", () => {
  const game = new Game([7], 42);
  game.display(game.w, []);
  const before = structuredClone(game.w);
  const local = { ...game.w.players[0] };
  game.control(local, { ...idle(), dx: 1 }, []);
  assert.notEqual(local.x, before.players[0].x);
  game.step({ 7: { ...idle(), dx: 1 } }, true);
  assert.deepEqual(game.w, before);
});

test("distant fights do not enter a regular player's world or change their controls", () => {
  const l = new Lab(10, "split", { rtt: 2, screen: [350, 260] });
  for (let i = 0; i < 60; i++) l.play();
  assert.equal(l.owners.length, 2);
  assert.ok(l.owners.every((o) => o.stats.steps === 60 && o.sector.stats.shots > 0));
  const owner = l.clients.get(1);
  assert.ok(!owner.sector && !owner.copies.size);
  assert.equal(owner.stats.steps, 0);
  assert.equal(owner.stats.remoteActions, 0);
  assert.ok(owner.view.pageCount < 80);
  const frame = l.views.get(1);
  assert.equal(frame.w.players.length, 5);
  assert.ok(frame.w.players.every((p) => p.id % 2));
  assert.ok(frame.w.zombies.length < l.recover().zombies.length);
  assert.ok(frame.ack >= 50);
});

test("crossing and firing under jitter never expose two copies, even if an owner fails", () => {
  const l = new Lab(25, "bridge", { rtt: 4, jitter: 2, wave: 4 });
  for (let t = 0; t < 115; t++) {
    l.play();
    if (t > 16 && t % 15 === 0) {
      const lost = l.owners[t % 4].id;
      const w = l.recover(new Set([lost]));
      assert.equal(w.players.length, 24);
      assert.equal(w.peak, 25);
      assert.equal(w.players.filter((p) => p.id === lost).length, 0);
      assert.equal(new Set(w.zombies.map((z) => z.id)).size, w.zombies.length);
      assert.equal(w.kills + w.spawning + w.zombies.length, l.initial.spawning + l.initial.zombies.length);
    }
  }
  const r = l.report();
  assert.ok(r.cross > 0 && r.shots > 0);
  assert.equal(r.stalls, 0);
  assert.ok(l.owners.every((p) => p.stats.replicated > 0));
});

test("a charging giant and its warning stay visible during a delayed handoff", () => {
  // Sometimes the camera receives the last stride, sometimes it gets
  // only the original windup before the next owner saves the arrival.
  for (const n of [10, 20]) {
    const l = new Lab(n, "split", {
      live: false,
      regions: 2,
      rtt: 4,
      jitter: 2,
      edit(w) {
        Object.assign(w, { wave: 10, peak: n, intermission: 0, walls: [], spawning: 1 });
        for (const p of w.players) p.inv = 0;
        Object.assign(w.players[0], { x: coord(CX + 4), y: coord(CY) });
        Object.assign(w.players[1], { x: coord(CX - 6), y: coord(CY + 15) });
        const game = new Game([], 0, w);
        game.spawnAt(CX - 6 + CY * COLS, w.nextId++, w.spawned++, COLOSSUS);
        w.zombies[0].delay = 26;
        for (let y of [CY, CY + 1]) for (let x of [CX - 2, CX + 2]) game.place(x, y, FORTIFIED, 1);
      },
    });
    let warned = false,
      landed = false;
    for (let i = 0; i < 140; i++) {
      l.play(() => idle());
      const w = l.views.get(1)?.w;
      if (!w) continue;
      const giant = w.zombies.find((z) => z.kind === COLOSSUS);
      if (giant?.charge?.phase === "windup") warned = true;
      if (!warned) continue;
      assert.ok(giant?.charge, "lost the warning at the border");
      if (giant.charge.phase === "dazed") landed = true;
      else assert.equal(giant.charge.target, CX + 8 + CY * COLS);
    }
    assert.ok(warned && landed);
    for (const owner of l.owners) {
      const w = l.recover(new Set([owner.id]));
      assert.deepEqual(
        w.walls.map((b) => b.hp),
        [350, 350],
      );
      assert.equal(w.zombies.length, 1);
      assert.equal(w.zombies[0].x, CX);
      assert.equal(w.zombies[0].charge.phase, "dazed");
    }
  }
});

test("a last stride across a delayed area border keeps the giant visible and hits both sides once", () => {
  const l = new Lab(10, "split", {
    live: false,
    regions: 2,
    rtt: 6,
    jitter: 2,
    edit(w) {
      Object.assign(w, { wave: 10, peak: 10, intermission: 0, walls: [], spawning: 1 });
      Object.assign(w.players[0], { x: coord(CX - 4), y: coord(CY), inv: 0 });
      Object.assign(w.players[1], { x: coord(CX), y: coord(CY), inv: 0 });
      const game = new Game([], 0, w);
      game.spawnAt(CX - 14 + CY * COLS, w.nextId++, w.spawned++, COLOSSUS);
      w.zombies[0].delay = 26;
    },
  });
  let warned = false,
    landed = false;
  for (let i = 0; i < 165; i++) {
    l.play(() => idle());
    const z = l.views.get(1)?.w.zombies.find((z) => z.kind === COLOSSUS);
    if (z?.charge?.phase === "windup") warned = true;
    if (!warned || landed) continue;
    assert.ok(z, "lost the Colossus on its last stride");
    if (z.charge.phase === "cooldown") {
      assert.equal(z.x, CX);
      landed = true;
    } else assert.equal(z.charge.target, CX + CY * COLS);
  }
  assert.ok(warned && landed);
  const w = l.recover();
  assert.deepEqual(
    w.players.filter((p) => p.id <= 2).map((p) => p.health),
    [30, 30],
  );
  assert.equal(w.zombies.length, 1);
  assert.equal(w.zombies[0].x, CX);
});

test("a turret sees over cover into the next area and keeps one kill through recovery", () => {
  const l = new Lab(10, "split", {
    live: false,
    regions: 2,
    rtt: 2,
    edit(w) {
      Object.assign(w, { wave: 9, peak: 10, spawning: 2, countdown: 99999, walls: [] });
      Object.assign(w.players[0], { x: coord(CX - 4), y: coord(CY) });
      w.crates.push({ x: coord(CX - 4), y: coord(CY), end: 1000 });
      const g = new Game([], 0, w);
      g.place(CX, CY, BARRICADE, 1);
      g.spawnAt(CX + 6 + CY * COLS, w.nextId++, w.spawned++, 0);
      w.zombies[0].delay = 500;
    },
  });
  let fired = false;
  for (let i = 0; i < 75; i++) {
    l.play((id, t) => {
      if (id === 1 && t === 4) return { ...idle(), dx: 1 };
      if (id === 1 && t === 9) return { ...idle(), ax: 3 * S, slot: TURRET, action: 1 };
      return idle();
    });
    if (l.views.get(1)?.events.some((e) => e.type === "fire" && e.gun === TURRET)) fired = true;
  }
  assert.ok(fired);
  l.verifyBackups();
  for (const owner of l.owners) {
    const w = l.recover(new Set([owner.id]));
    const p = w.players.find((p) => p.id === 1);
    assert.deepEqual([p.looted, p.built, p.turrets, p.kills, w.kills, w.zombies.length], [1, 1, 0, 1, 1, 0]);
    assert.equal(w.walls.find((wall) => wall.kind === TURRET).x, CX - 1);
  }
});

test("a region with no reachable standby freezes while an unrelated fight keeps advancing", () => {
  const l = new Lab(10, "split");
  for (let i = 0; i < 25; i++) l.play();
  const isolated = l.owners[0],
    independent = l.owners[1];
  l.cut.add(isolated.id);
  const before = isolated.committedTick;
  for (let i = 0; i < 28; i++) l.play();
  assert.equal(isolated.committedTick, before);
  assert.ok(isolated.stats.stalls > 0);
  assert.ok(independent.committedTick > before + 22);
  const w = l.recover(new Set([isolated.id]));
  assert.equal(w.players.length, 9);
  assert.equal(w.kills + w.zombies.length + w.spawning, l.initial.spawning + l.initial.zombies.length);
});

import { Motion } from "../src/motion.ts";
test("camera changes and paired snapshots interpolate the same fighter over missing ticks", () => {
  const m = new Motion();
  const p = { id: 42, x: 60, y: 40 };
  m.capture(18, [
    { id: 10, x: 250, y: 0 },
    { ...p, x: 54 },
  ]);
  m.capture(20, [p]);
  const moved = { ...p, x: 66 };
  m.advance(22, 1000, 100, 0, true, false);
  assert.deepEqual(m.position(0, moved), { id: 42, x: 58.5, y: 40 });
  m.advance(22, 1000, 134, 1, true, false);
  const x = m.position(0, moved).x;
  assert.ok(x > 61 && x < 63);
  m.advance(22, 1000, 145, 2, true, true);
  assert.equal(m.position(0, moved).x, 66);
});

import { canvasSize, validCanvas } from "../src/camera.ts";
test("only the owner's position can move a camera, and resizing sends just its dimensions", () => {
  for (const [w, h] of [
    [390, 844],
    [800, 390],
    [640, 480],
    [1920, 1080],
    [3840, 2160],
    [7680, 4320],
    [300, 4900],
  ])
    assert.ok(validCanvas(...canvasSize(w, h)));
  assert.equal(validCanvas(1008, 720), false);
  const screen = [320, 200],
    l = new Lab(10, "split", { rtt: 2, screen });
  for (let i = 0; i < 20; i++) l.play();
  const client = l.clients.get(1),
    worker = l.clients.get(l.layout.workers[client.service]);
  const first = client.view.pageCount;
  assert.equal(client.stats.traffic[2], 5);
  // A viewer cannot choose all the pages or name a distant point.
  worker.receive(1, new Uint8Array([2, ...new Array(15).fill(255)]));
  worker.receive(1, new Uint8Array([2, 255, 255, 255, 255]));
  for (let i = 0; i < 10; i++) l.play();
  assert.ok(l.views.get(1).w.players.every((p) => p.id % 2));
  screen[0] = 610;
  screen[1] = 380;
  for (let i = 0; i < 35; i++) l.play();
  assert.equal(client.stats.traffic[2], 10);
  assert.ok(client.view.pageCount > first);
  assert.ok(l.views.get(1).ack >= 55);
});

test("repeated wave transitions with jitter keep identifiers, refills and totals in sync", () => {
  const n = 12,
    waves = 5;
  const lab = new Lab(n, "bridge", {
    rtt: 4,
    jitter: 2,
    regions: 4,
    edit: (w) => {
      for (const p of w.players) {
        p.inv = 10000;
        p.health = 11;
        p.barricades = p.fortified = p.ammo = 0;
      }
    },
  });
  const owners = lab.owners;
  const dead = new Set();
  let finished = 0,
    expected = 0;
  for (let i = 0; i < 2000 && finished < waves; i++) {
    // Shorten the fighting only. All spawning, rewards, clocks, drains,
    // wave transitions, replica updates and receipts use production rules.
    for (const { sector: s } of owners)
      for (const z of s.w.zombies)
        if (s.w.wave === finished + 1 && z.hp > 0) {
          assert.ok(!dead.has(z.id));
          dead.add(z.id);
          s.damageZombie(z, z.hp, undefined);
        }
    lab.play(() => idle(), false);
    if (i % 53 === 0) {
      const lost = owners[(i / 53) % owners.length];
      const snapshot = lab.recover(new Set([lost.id]));
      let budget = 0;
      for (let wave = 1; wave <= snapshot.wave; wave++) budget += waveBudget(wave, n);
      assert.equal(snapshot.kills + snapshot.spawning + snapshot.zombies.length, budget);
      assert.ok(snapshot.zombies.length <= ACTIVE_LIMIT);
    }
    assert.ok(owners.every((o) => !o.sector.w.intermission));
    if (owners.every((o) => o.sector.w.wave === finished + 2)) {
      expected += waveBudget(++finished, n);
      const w = lab.recover();
      assert.equal(w.kills, expected);
      for (const p of w.players) {
        const { capacity, refill } = equipment[BARRICADE];
        const earned = Math.floor(p.kills / KILLS_PER_BARRICADE) + refill * finished;
        assert.equal(p.barricades, Math.min(capacity, earned));
        assert.equal(
          p.fortified,
          Math.min(equipment[FORTIFIED].capacity, finished * equipment[FORTIFIED].refill),
        );
      }
      assert.equal(dead.size, expected);
      const next = waveBudget(finished + 1, n);
      assert.equal(w.zombies.length + w.spawning, next);
      assert.equal(w.nextId, expected + next + 1);
      assert.ok(w.players.every((p) => p.health === Math.min(11 + 22 * finished, 100)));
    }
  }
  assert.equal(finished, waves);
});

test("the first spawns account for teammates across delayed area links", () => {
  for (const spread of [false, true]) {
    const n = spread ? 6 : 24;
    const lab = new Lab(n, spread ? "crowd" : "split", {
      live: false,
      regions: spread ? 2 : 3,
      rtt: 6,
      jitter: 1,
      edit(w) {
        if (!spread) return;
        for (const [k, p] of w.players.entries()) {
          p.x = coord(28 + (k % 3) * 56);
          p.y = coord(k < 3 ? 30 : 90);
        }
      },
    });
    const seen = new Set();
    for (let t = 0; t < 45; t++) {
      lab.play(() => idle());
      for (const { sector } of lab.owners) {
        for (const z of sector.w.zombies) {
          if (seen.has(z.id)) continue;
          seen.add(z.id);
          const x = z.from % COLS,
            y = Math.floor(z.from / COLS);
          if (spread) assert.ok(x === 1 || x === COLS - 2 || y === 1 || y === ROWS - 2);
          else {
            const nearest = Math.min(
              ...lab.initial.players.map((p) => Math.max(Math.abs(x - grid(p.x)), Math.abs(y - grid(p.y)))),
            );
            assert.ok(nearest >= 26 && nearest <= 32, "unexpected opening distance " + nearest);
          }
        }
      }
    }
    assert.ok(seen.size >= 20 * n, "missing opening pack");
    const w = lab.recover();
    assert.equal(w.spawning + w.zombies.length + w.kills, waveBudget(1, n));
    lab.verifyBackups();
  }
});

test("a crowded fight keeps spawning even when most open tiles belong to a few areas", () => {
  const l = new Lab(224, "crowd");
  let kills = 0;
  // Hold auto-fire so players save their ammo while the horde approaches.
  const defend = () => ({ ...idle(), fire: 2 });
  for (let i = 1; i <= 1500; i++) {
    l.play(defend, false);
    if (i % 15) continue;
    const counts = l.audit();
    assert.ok(counts.left > 0);
    assert.ok(counts.living >= ACTIVE_LIMIT / 2, "Starved arena at step " + i);
    if (i < 750 || i % 150) continue;
    assert.ok(counts.kills > kills);
    kills = counts.kills;
  }
  assert.ok(kills > 1000);
});

test("early controls wait for ownership, take effect on arrival and survive a quick turn without repeating a tap", () => {
  const lab = new Lab(10, "split", {
    rtt: 4,
    live: false,
    edit(w) {
      w.walls = [];
      w.wave = 1;
      w.intermission = 0;
      Object.assign(w.players[0], { x: coord(CX - 5), y: coord(CY), grenades: 3 });
      w.zombies = [
        { id: w.nextId++, kind: 0, x: 75, y: 15, from: 75 + COLS * 15, moved: 0, delay: 999, hp: 1, hit: 0 },
      ];
      w.spawned = 1;
    },
  });
  const [west, east] = lab.owners;
  const local = (c) => c.sector.w.players.find((p) => p.id === 1);
  let queued = false,
    arrived = false;
  for (let i = 0; i < 80; i++) {
    lab.play((id, t) =>
      id === 1
        ? { ...idle(), dx: t > 23 ? -1 : 1, ax: 220, slot: GRENADE, action: t === 20 ? 3 : 0 }
        : idle(),
    );
    if (!arrived && east.controls.has(1) && !local(east)) {
      queued = true;
      assert.equal(local(west), undefined);
      assert.equal(east.sector.w.grenades.length, 0);
      assert.ok(lab.views.get(1).ack < 20);
      assert.equal(lab.recover(new Set([west.id])).players.find((p) => p.id === 1).grenades, 3);
    }
    if (!arrived && local(east)) {
      arrived = true;
      assert.equal(local(east).x, east.sector.bounds.left * S + 3);
      assert.equal(local(east).grenades, 2);
    }
  }
  assert.ok(queued && arrived);
  assert.equal(east.controls.has(1), false);
  assert.ok(local(west).x < coord(CX - 5));
  assert.equal(lab.views.get(1).w.players.find((p) => p.id === 1).grenades, 2);
  assert.ok(lab.views.get(1).ack >= 70);
  for (const [id, view] of lab.views) {
    if (id === 1) continue;
    const visitor = view.w.players.find((p) => p.id === 1);
    if (visitor) assert.equal(visitor.grenades, 0);
  }
  assert.equal(lab.recover(new Set([east.id])).players.find((p) => p.id === 1).grenades, 2);
});

test("slow, advancing area receipts allow immediate input without unbounded prediction during a stall", () => {
  const game = new Game([1, 2], 44);
  const w = game.w,
    me = w.players[0];
  Object.assign(me, { x: coord(30), y: coord(6) });
  w.walls = [];
  w.wave = 1;
  w.intermission = 0;
  game.display(w, []);
  const start = me.x,
    pred = new Prediction(),
    shown = [];
  const move = (input = { dx: 1 }) => pred.sample(game, me, { ...idle(), ...input }, (e) => shown.push(e));
  // Cross the 16-bit boundary while the round trip is 20 samples.
  pred.sequence = 65534;
  const first = move(),
    second = move();
  assert.equal(first.sample, 65535);
  assert.equal(second.sample, 0);
  for (let i = 3; i <= 21; i++) move();
  assert.equal(pred.player.x, start + 45);
  me.x += 3;
  pred.reconcile(game, me, first.sample, 700);
  move();
  pred.reconcile(game, me, first.sample, 725);
  assert.equal(pred.player.x, me.x + 45, "one or repeated old receipts cannot expand the window");
  me.x += 3;
  pred.reconcile(game, me, second.sample, 735);
  assert.equal(pred.player.x, me.x + 60, "replays the whole acknowledged delay");
  assert.equal(pred.widerView, true);
  const original = structuredClone(w);
  move({ dx: 0, dy: 1, fire: 1, ax: 220 });
  assert.equal(pred.player.y, me.y + 3);
  assert.equal(shown.filter((e) => e.type === "fire").length, 1);
  // A stale receipt must not keep extending the estimate.
  for (let i = 0; i < 60; i++) {
    move();
    pred.reconcile(game, me, second.sample, 770 + i * 33);
    assert.ok(pred.player.x <= me.x + 72);
  }
  assert.equal(pred.player.x, me.x + 72);
  assert.deepEqual(w, original);
  pred.reconcile(game, me, pred.sequence, 3000);
  assert.deepEqual(pred.player, me);
  for (let i = 0; i < 50; i++) move();
  assert.equal(pred.player.x, me.x + 45, "a fast route returns to the ordinary cap");
  assert.equal(pred.widerView, true);
  for (let i = 0; i < 10; i++) move();
  assert.equal(pred.widerView, false);
  pred.reset();
  for (let i = 0; i < 35; i++) move();
  assert.equal(pred.player.x, me.x + 45);
});

test("the simulation verifies every assigned backup, including volunteers without an area", () => {
  const lab = new Lab(10);
  for (let t = 0; t < 30; t++) lab.play();
  lab.verifyBackups();
  const helper = [...lab.clients.values()].find((c) => c.copies.size && !c.sector);
  assert.ok(helper);
  helper.copies.delete(helper.copies.keys().next().value);
  assert.throws(() => lab.verifyBackups(), /Missing backup/);
});

test("publication needs independent backup receipts for the same prefix", () => {
  const lab = new Lab(10);
  const a = lab.owners[0];
  const peers = a.d.backups(0).map((k) => a.d.layout.workers[k]);
  assert.equal(peers.length, 3);
  // Build three updates without delivering the pending link messages.
  a.tick();
  a.tick();
  const ack = (which, n) => a.receive(peers[which], new Uint8Array([6, n]));
  assert.equal(a.journal.latest, 3);
  assert.throws(() => ack(0, 4));
  ack(0, 3);
  ack(0, 3);
  ack(0, 2);
  assert.equal(a.journal.committed, 0);
  ack(2, 1);
  assert.equal(a.journal.committed, 1);
  ack(1, 2);
  assert.equal(a.journal.committed, 2);
  ack(2, 3);
  assert.equal(a.journal.committed, 3);
  assert.equal(a.stats.commits, 3);
});

test("losing a primary and any one backup together keeps published results during live crossings", () => {
  const lab = new Lab(48, "bridge", { rtt: 4, jitter: 1 });
  for (let i = 0; i < 140; i++) {
    lab.play();
    if (i < 30 || i % 19 !== 0) continue;
    lab.verifyBackups();
    const victim = lab.owners[i % lab.owners.length];
    const d = victim.d,
      workers = d.layout.workers;
    for (const backup of d.backups(victim.worker)) {
      const missing = new Set([victim.id, workers[backup]]);
      const w = lab.recover(missing);
      assert.equal(w.players.length, 46);
      assert.equal(new Set(w.players.map((p) => p.id)).size, 46);
      assert.ok(w.players.every((p) => !missing.has(p.id)));
      assert.equal(
        w.kills + w.spawning + w.zombies.length,
        lab.initial.spawning + lab.initial.zombies.length,
      );
      assert.equal(new Set(w.zombies.map((z) => z.id)).size, w.zombies.length);
      assert.ok(w.kills >= lab.clients.get(1).totals.kills);
    }
    const missing = new Set([
      victim.id,
      ...d
        .backups(victim.worker)
        .slice(0, 2)
        .map((a) => workers[a]),
    ]);
    assert.throws(() => lab.recover(missing), /Missing evidence/);
  }
  assert.ok(lab.report().cross > 0);
});

test("a viewer returning before the first saved position starts with a complete camera", () => {
  const lab = new Lab(36, "bridge", { rtt: 2 });
  const guest = lab.clients.get(1);
  const service = lab.clients.get(lab.layout.workers[guest.service]);
  // The new route has arrived. The old link cannot deliver a picture
  // and the new one will open only after several updates.
  lab.cut.add(1);
  service.mute(1);
  for (let i = 0; i < 18; i++) lab.play();
  assert.equal(guest.stats.frames, 0);
  lab.cut.delete(1);
  guest.requestView();
  for (let i = 0; i < 12; i++) lab.play();
  assert.ok(guest.stats.frames > 1);
  assert.ok(lab.views.get(1).ack >= 20);
  assert.equal(guest.totals.count, 36);
  lab.audit();
});

test("one full viewer queue skips pictures, tracks a moving camera and resumes from the last delivered picture", () => {
  const options = {
    live: false,
    screen: [152, 144],
    edit(w) {
      for (const p of w.players) {
        p.x = coord(9);
        p.y = coord(5);
      }
    },
  };
  const lab = new Lab(10, "split", options),
    reference = new Lab(10, "split", options);
  const guest = lab.clients.get(1),
    via = lab.clients.get(lab.layout.workers[guest.service]);
  const buddy = lab.layout.seats.find(([id, service]) => id !== 1 && service === guest.service)[0];
  // Clear the path as the camera travels through the approaching horde.
  const move = (id, t) => (id === 1 && t < 220 ? { ...idle(), dx: 1, fire: 1, ax: 120 } : idle());
  // Skipping a picture changes the insertion order of visible actors.
  const frame = (l) => {
    const v = structuredClone(l.views.get(1));
    v.w.zombies.sort((a, b) => a.id - b.id);
    return v;
  };
  let last, others;
  for (let t = 1; t <= 260; t++) {
    if (t === 20) {
      via.port.busyViewer = (id) => id === 1;
      last = lab.frames.get(1);
      others = lab.frames.get(buddy);
      assert.ok(last > 0);
    }
    if (t === 232) {
      assert.equal(lab.frames.get(1), last + 1, "only the last picture already on the wire arrives");
      assert.ok(
        lab.frames.get(buddy) > others + 150,
        "another viewer on the same connection service must advance",
      );
      via.port.busyViewer = undefined;
      // Even if there are no further updates, flushing after the queue
      // drains must replace the old view once, against its true baseline.
      via.draw();
      via.draw();
    }
    lab.play(move);
    reference.play(move);
    lab.audit();
    if (t >= 236) {
      assert.deepEqual(frame(lab), frame(reference));
      assert.ok(lab.views.get(1).ack >= t - 12);
    }
  }
  assert.ok(lab.views.get(1).w.players.find((p) => p.id === 1).x > coord(48));
  assert.ok(lab.report().cross > 0);
  assert.deepEqual(lab.recover(), reference.recover());
  lab.verifyBackups();
});
