import test from "node:test";
import assert from "node:assert/strict";
import { BuildStroke } from "../src/build-stroke.ts";
import {
  BARRICADE,
  FORTIFIED,
  Game,
  PISTOL,
  equipment,
  S,
  WALL_HP,
  CX,
  CY,
  coord,
  grid,
} from "../src/game.ts";

const point = (x, y) => ({ x: coord(CX + x), y: coord(CY + y) });
function paint(game, stroke) {
  const p = game.w.players[0];
  const tiles = [];
  let command;
  while ((command = stroke.take(game, p))) {
    assert.equal(command.action, 1);
    tiles.push([grid(p.x + command.ax) - CX, grid(p.y + command.ay) - CY]);
    game.step({ 1: command });
  }
  return tiles;
}

test("one player can build a full 7 by 7 perimeter while the first wave approaches", () => {
  const game = new Game();
  const stroke = new BuildStroke();
  const [player] = game.w.players;
  for (const side of [-3, 3]) {
    stroke.begin(BARRICADE, point(-3, side));
    stroke.extend(point(3, side));
    stroke.end();
    assert.equal(paint(game, stroke).length, 7);
    stroke.begin(FORTIFIED, point(side, -2));
    stroke.extend(point(side, 2));
    stroke.end();
    assert.equal(paint(game, stroke).length, 5);
  }
  assert.equal(game.w.wave, 1);
  assert.equal(game.w.intermission, 0);
  assert.equal(player.built, 24);
  assert.equal(player.barricades, 2);
  assert.equal(player.fortified, 2);
});

test("fast swipes fill each tile once, including corners, before and after release", () => {
  const stroke = new BuildStroke(),
    game = new Game();
  stroke.begin(BARRICADE, point(-3, -2));
  stroke.extend(point(-3, -2));
  assert.deepEqual(paint(game, stroke), [[-3, -2]]);
  stroke.extend(point(2, -2));
  stroke.extend(point(-3, -2));
  stroke.extend(point(-1, 0));
  stroke.end();
  game.w.players[0].x += S;
  assert.deepEqual(paint(game, stroke), [
    [-2, -2],
    [-1, -2],
    [0, -2],
    [1, -2],
    [2, -2],
    [-2, -1],
    [-1, 0],
  ]);
  assert.equal(game.w.players[0].barricades, equipment[BARRICADE].capacity - 8);
  assert.deepEqual(paint(game, stroke), []);
});

test("crossing a damaged wall or a player skips that square and only an explicit click repairs", () => {
  const stroke = new BuildStroke(),
    game = new Game();
  game.place(CX - 1, CY);
  const old = game.w.walls.at(-1);
  old.hp = 30;
  stroke.begin(PISTOL, point(-2, 0));
  stroke.extend(point(2, 0));
  assert.deepEqual(paint(game, stroke), [
    [-2, 0],
    [1, 0],
    [2, 0],
  ]);
  assert.equal(old.hp, 30);
  assert.equal(game.w.players[0].barricades, equipment[BARRICADE].capacity - 3);
  stroke.end();
  stroke.begin(BARRICADE, point(-1, 0));
  assert.deepEqual(paint(game, stroke), [[-1, 0]]);
  stroke.extend(point(-1, 0));
  assert.deepEqual(paint(game, stroke), []);
  assert.equal(old.hp, WALL_HP);
  assert.equal(game.w.players[0].barricades, equipment[BARRICADE].capacity - 3 - 1);
});

test("a touch preview is free until dragged, and interruptions discard unplaced blocks", () => {
  const stroke = new BuildStroke(),
    game = new Game();
  game.w.players[0].fortified = 4; // The fifth empty square must stay empty.
  stroke.begin(FORTIFIED, point(-3, 2), true);
  assert.deepEqual(paint(game, stroke), []);
  stroke.extend(point(1, 2));
  stroke.cancel();
  assert.deepEqual(paint(game, stroke), []);
  stroke.begin(FORTIFIED, point(-3, 2), true);
  stroke.extend(point(-2, 2));
  stroke.extend(null);
  stroke.extend(point(2, 2));
  stroke.extend(point(5, 2));
  stroke.end();
  assert.deepEqual(paint(game, stroke), [
    [-3, 2],
    [-2, 2],
    [2, 2],
    [3, 2],
  ]);
  assert.equal(game.w.players[0].fortified, 0);
  assert.equal(game.w.players[0].barricades, equipment[BARRICADE].capacity);
  assert.ok(game.w.walls.slice(-4).every((w) => w.kind === FORTIFIED));
});
