import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, HZ, CX, CY, coord, checksum } from "../src/game.ts";
import { musicCue } from "../src/music.ts";

test("the music follows local danger without changing the shared game", () => {
  const g = new Game([1, 2]);
  g.step({}, true);
  const { w } = g;
  w.players[1].x = coord(CX + 30);
  w.zombies = w.zombies.slice(0, 6);
  for (const [i, z] of w.zombies.entries()) {
    z.x = CX + i;
    z.y = CY + 3;
  }
  const before = checksum(w);
  const close = musicCue(w, 1),
    far = musicCue(w, 2);
  assert.equal(close.section, "fight");
  assert.ok(close.intensity > far.intensity);
  assert.equal(checksum(w), before);
  w.players[1].health = 15;
  assert.ok(musicCue(w, 2).intensity > far.intensity);
  w.players[1].health = 100;
  w.wave = 30;
  assert.ok(musicCue(w, 2).intensity > far.intensity);
  assert.equal(musicCue(w, 1).intensity, 1);
});

test("music changes for the menu, countdown, next wave and defeat", () => {
  const g = new Game();
  const { w } = g;
  assert.equal(musicCue(null, 1).section, "menu");
  assert.deepEqual(musicCue(w, 1), { section: "build", wave: 0, intensity: 0 });
  g.step({}, true);
  assert.equal(musicCue(w, 1).section, "fight");
  w.intermission = 10 * HZ;
  assert.deepEqual(musicCue(w, 1), { section: "build", wave: 1, intensity: 0 });
  w.intermission = 1;
  assert.ok(musicCue(w, 1).intensity > 0.95);
  w.intermission = 0;
  w.wave++;
  assert.equal(musicCue(w, 1).section, "fight");
  w.over = true;
  assert.equal(musicCue(w, 1), null);
});
