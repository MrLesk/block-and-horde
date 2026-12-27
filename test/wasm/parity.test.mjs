// Optional suite. Running ordinary game tests never requires a Rust installation.
import test from "node:test";
import assert from "node:assert/strict";
import {
  Game,
  COLS,
  ROWS,
  coord,
  terrain,
  idle,
  BARRICADE,
  FORTIFIED,
  SPIKES,
  BLAST_WALL,
  TURRET,
  variants,
} from "../../src/game.ts";
import { COLOSSUS } from "../../src/infected.ts";
import { OWNER_LIMIT } from "../../src/regions/policy.ts";
import { crowd } from "../crowd.mjs";
import { Lab } from "../region-lab.mjs";
import { buildCore } from "./build.mjs";
import { attach, counters } from "./adapter.mjs";
import { modes } from "./stats.mjs";
const { module } = await buildCore();

function compare(actual, ref, where) {
  for (const key of ["w", "events", "distance", "detour", "goal", "crowd", "sources", "distantWalls", "m"]) {
    assert.deepEqual(actual[key], ref[key], where + " / " + key);
  }
}
function copies(w) {
  return modes.map((mode) => {
    const game = new Game([], 0, structuredClone(w));
    attach(game, mode, module);
    return game;
  });
}
function verify(games, at) {
  for (let i = 1; i < games.length; i++) compare(games[i], games[0], modes[i] + " / " + at);
}

test("1,000 zombies, moving players and mid-run wall edits match on every step", () => {
  const games = copies(crowd());
  const seed = games[0];
  const emptyRow = () => {
    for (let i = 2 * COLS + 2; i < COLS * (ROWS - 2); i++) {
      if (i % COLS < 3 || i % COLS >= COLS - 3) continue;
      if ([i - 1, i, i + 1].every((j) => !terrain[j] && !seed.crowd[j] && !seed.barriers[j]))
        return [i % COLS, Math.floor(i / COLS)];
    }
    throw Error("No free tiles");
  };
  let usedSecondGraph = false;
  for (let t = 0; t < 600; t++) {
    const frame = { 1: { ...idle(), dx: t % 80 < 40 ? 1 : -1 }, 2: { ...idle(), dy: t % 80 < 40 ? -1 : 1 } };
    const position = t % 100 === 0 ? emptyRow() : undefined;
    for (const g of games) {
      if (position) g.place(...position);
      if (t % 100 === 55 && g.w.walls.length) g.remove(g.w.walls.at(-1));
      g.step(frame);
    }
    usedSecondGraph ||= seed.distantWalls;
    verify(games, t);
  }
  assert.ok(usedSecondGraph);
  assert.equal(seed.w.tick, 600);
  assert.equal(seed.w.zombies.length, 1000);
});

function monster(g, x, y, kind = 0) {
  const id = g.w.nextId++;
  const z = { id, x, y, kind, delay: 1, hit: 1, from: x + y * COLS, moved: 0, hp: variants[kind].hp };
  g.crowd[z.from] = id;
  g.w.zombies.push(z);
  return z;
}
function emptyGame() {
  const g = new Game([1, 2], 55);
  for (const wall of [...g.w.walls]) g.remove(wall);
  g.w.wave = 13;
  g.w.intermission = 0;
  g.w.nextId = 0xf0000000;
  g.w.tick = 100_000_000;
  for (const p of g.w.players) Object.assign(p, { x: coord(42), y: coord(30), inv: 0 });
  return g;
}

test("a closer turret draws a Brute until it breaks, then player routing resumes", () => {
  const g = emptyGame();
  g.place(48, 30, TURRET, 1);
  monster(g, 46, 30, 2).hp = 10;
  const games = copies(g.w);
  const [brute] = games[0].w.zombies;
  for (let t = 0; t < 50; t++) {
    for (const game of games) game.step({});
    verify(games, t);
    if (!t) assert.equal(brute.x, 47);
  }
  assert.equal(games[0].w.walls.length, 0);
  assert.equal(brute.x, 46);
});

test("both targets on one cell, high IDs, bite order, cooldowns and downed players", () => {
  const g = emptyGame();
  g.w.players[0].health = 5;
  for (const [x, y] of [
    [41, 30],
    [43, 30],
    [42, 31],
    [42, 29],
  ])
    monster(g, x, y);
  const games = copies(g.w);
  for (let t = 0; t < 60; t++) {
    for (const game of games) game.step({});
    verify(games, t);
    if (!t)
      assert.deepEqual(
        games[0].w.players.map((p) => p.health),
        [0, 90],
      );
  }
});

for (const kind of [BARRICADE, SPIKES, BLAST_WALL]) {
  test("wall pressure, a freed tile and ordered effects for wall " + kind, () => {
    const g = emptyGame();
    g.place(42, 29, kind, 1);
    g.w.walls[0].hp = 3;
    for (let y = 28; y >= 24; y--) monster(g, 42, y);
    const games = copies(g.w);
    for (let t = 0; t < 80; t++) {
      for (const game of games) game.step({});
      verify(games, t);
      if (!t) {
        if (kind === SPIKES) assert.ok(games[0].w.kills);
        if (kind === BLAST_WALL) assert.ok(games[0].w.walls[0].fuse);
        if (kind === BARRICADE) assert.equal(games[0].w.walls.length, 0);
      }
    }
  });
}

test("only the Colossus finishes its charge after the last player leaves an area", () => {
  const g = emptyGame();
  monster(g, 27, 30);
  g.w.spawning = 1;
  g.spawnAt(30 + 30 * COLS, g.w.nextId++, 0, COLOSSUS);
  g.w.zombies[1].delay = 1;
  monster(g, 27, 31);
  for (const x of [37, 38]) for (const y of [30, 31]) g.place(x, y, FORTIFIED, 1);
  const games = copies(g.w);
  let hits = 0;
  for (let t = 0; t < 115; t++) {
    for (const game of games) {
      // The target leaves while the giant is charging. Only the
      // committed attack advances until someone returns to the area.
      if (t === 69) {
        assert.equal(game.w.zombies[1].charge.phase, "windup");
        game.w.players = [];
      }
      game.w.tick++;
      game.events = [];
      game.horde();
    }
    hits += games[0].events.filter((e) => e.type === "crash").length;
    verify(games, t);
  }
  assert.equal(hits, 1);
  assert.deepEqual(
    games[0].w.walls.map((b) => b.hp),
    [350, 350],
  );
  assert.equal(games[0].w.zombies[1].charge.phase, "dazed");
});

test("all graph distances and target tie breaks match after changing walls and sources", () => {
  const seed = emptyGame(),
    games = copies(seed.w);
  for (let i = 0; i < 120; i++) {
    const players = [];
    for (let p = 0; p < 1 + seed.random(200); p++) {
      const x = 1 + seed.random(COLS - 2),
        y = 1 + seed.random(ROWS - 2);
      if (!terrain[x + y * COLS]) players.push({ x: coord(x), y: coord(y) });
    }
    for (const game of games) {
      if (i % 6 === 0) game.place(42, 29);
      if (i % 6 === 4) game.remove(game.w.walls[0]);
      game.paths(players);
    }
    verify(games, i);
  }
});

for (const [players, layout, wave, ticks, jitter] of [
  [20, "split", 12, 180, 0],
  [32, "bridge", 5, 160, 1],
  [100, "crowd", 12, 150, 0],
  [100, "split", 1, 150, 0],
])
  test(`${players} players in ${layout}, wave ${wave} · same state, packet bytes and recovery`, (t) => {
    const stats = counters();
    const labs = modes.map((mode) => {
      const lab = new Lab(players, layout, { wave, jitter, regions: players <= OWNER_LIMIT ? 1 : undefined });
      for (const { sector } of lab.owners) attach(sector, mode, module, stats);
      return lab;
    });
    const first = labs[0];
    function messages(at) {
      const ref = first.queues.get(at);
      for (let i = 1; i < labs.length; i++)
        assert.deepEqual(labs[i].queues.get(at), ref, `${modes[i]} traffic at step ${at}`);
      return ref?.length ?? 0;
    }
    let packets = 0;
    for (let step = 1; step <= ticks; step++) {
      packets += messages(step);
      for (const lab of labs) lab.play();
      const areas = first.owners;
      for (let i = 1; i < labs.length; i++) {
        for (const peer of labs[i].owners)
          compare(peer.sector, areas[peer.worker].sector, `${modes[i]} / step ${step} / area ${peer.worker}`);
      }
      first.audit();
      if (step % 50 === 0 || step === ticks) {
        const lost = new Set([areas[step % areas.length].id]);
        const reference = first.recover(lost);
        assert.equal(reference.players.length, players - 1);
        for (const lab of labs.slice(1)) assert.deepEqual(lab.recover(lost), reference);
      }
    }
    for (const time of first.queues.keys()) packets += messages(time);
    for (const lab of labs) {
      assert.equal(lab.sent, packets);
      lab.verifyBackups();
      assert.deepEqual(lab.report(), first.report());
    }
    const { shots, cross } = first.report();
    assert.ok(stats.actors && stats.commits && stats.searches && shots);
    if (players > OWNER_LIMIT) assert.ok(cross > 0);
    t.diagnostic(
      `${packets} packets per version, ${shots} shots, ${cross} crossings, ${stats.actors} zombie decisions`,
    );
  });
