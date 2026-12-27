import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, GRENADE, checkpointHash, idle } from "../src/game.ts";
import { packWorld, unpackWorld } from "../src/snapshot.ts";
import { MAX_PLAYERS } from "../src/session.ts";

test("the compact snapshot restores all fields and simulates the same next steps", () => {
  const game = new Game([1, 2, 7], 3812);
  for (let n = 0; n < 75; n++) game.step({}, n === 0);
  assert.ok(game.w.zombies.length);
  const a = game.w.players[0];
  a.rapid = 0;
  a.fuel = 0;
  game.w.players[1].fuel = 67;
  a.rounds = 0;
  game.w.players[1].rounds = 7;
  game.w.players[1].rapid = 84;
  const grenade = { who: 1, x: a.x, y: a.y, tx: a.x + 36, ty: a.y - 26, end: game.w.tick + 10 };
  game.w.grenades.push({ ...grenade, kind: GRENADE });
  game.w.rockets.push({ ...grenade, start: game.w.tick });
  game.w.crates.push({ x: a.x + 24, y: a.y, end: game.w.tick + 33 });
  const original = structuredClone(game.w);
  const unpacked = unpackWorld(JSON.parse(JSON.stringify(packWorld(game.w))));
  assert.deepEqual(unpacked, original);
  assert.deepEqual(game.w, original);
  const peer = new Game([], 0, unpacked);
  for (let n = 0; n < 180; n++) {
    const commands = { 1: { ...idle(), fire: 1, ax: -71, ay: 9, dx: n % 2 } };
    game.step(commands);
    peer.step(commands);
    assert.equal(checkpointHash(peer.w), checkpointHash(game.w));
  }
});
test("a full room snapshot uses less than half the raw JSON and rejects bad rows", () => {
  const game = new Game(
    Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1),
    666,
  );
  const packed = packWorld(game.w);
  assert.equal(packed.players.length, MAX_PLAYERS);
  assert.ok(JSON.stringify(packed).length < JSON.stringify(game.w).length / 2);
  assert.equal(checkpointHash(unpackWorld(packed)), checkpointHash(game.w));
  packed.players.push(packed.players[0]);
  assert.equal(unpackWorld(packed), undefined);
  packed.players.pop();
  packed.players[0].pop();
  assert.equal(unpackWorld(packed), undefined);
  assert.equal(unpackWorld({ ...packWorld(game.w), walls: [{}] }), undefined);
});

test("a broken copy cannot create duplicate fighters or crash a lookup during the next step", () => {
  const game = new Game([1, 2], 66);
  for (let i = 0; i < 60; i++) game.step({}, i === 0);
  game.place(7, 8);
  assert.ok(unpackWorld(packWorld(game.w)));
  for (const corrupt of [
    (w) => delete w.seed,
    (w) => (w.kills = "2"),
    (w) => (w.players = []),
    (w) => (w.players[1].id = 1),
    (w) => (w.players[1].slot = -1),
    (w) => (w.players[0].gun = 2),
    (w) => (w.players[0].gun = 4),
    (w) => (w.zombies[0].kind = 100),
    (w) => (w.walls[0].kind = 0),
    (w) => (w.walls[0].kind = -1),
  ]) {
    const w = structuredClone(game.w);
    corrupt(w);
    assert.equal(unpackWorld(packWorld(w)), undefined);
  }
});
