import assert from "node:assert/strict";
import { Game, W, H, COLS, CX, CY, coord } from "../src/game.ts";
import { tileAt } from "./build-rows.mjs";

// Check the pixels players see against the key. A position in the network
// feed alone doesn't prove it reached a worker's or guest's canvas.
export const pin = (page, shape, point, present = true) =>
  page.waitForFunction(
    ({ shape, x, y, present }) => {
      const map = document.getElementById("minimap");
      const key = document.querySelector("#minimap-frame .pin-" + shape);
      const color = getComputedStyle(key).backgroundColor;
      const ctx = map.getContext("2d");
      const [r, g, b] = ctx.getImageData(x * map.width, y * map.height, 1, 1).data;
      return (color === "rgb(" + [r, g, b].join(", ") + ")") === present;
    },
    { shape, x: point.x / W, y: point.y / H, present },
  );

export async function checkMinimap(page) {
  const game = new Game([1], 435);
  const { w } = game;
  Object.assign(w, { wave: 2, spawning: 2, intermission: 0, countdown: 1800 });
  game.spawnAt(20 * COLS + 16, w.nextId++, 0, 0);
  w.zombies[0].delay = 1500;
  await page.evaluate((w) => lab.launch(w), w);
  const map = page.locator("#minimap");
  assert.ok(await map.isVisible());
  await pin(page, "you", w.players[0]);
  const red = { x: coord(16), y: coord(20) };
  await pin(page, "zombie", red);
  await page.evaluate(() => (lab.game.w.zombies.length = 0));
  await pin(page, "zombie", red, false);

  const target = await tileAt(page, 5, 0);
  const wall = { x: coord(CX + 5), y: coord(CY) };
  await pin(page, "wall", wall, false);
  await page.mouse.click(target.x, target.y, { button: "right" });
  await pin(page, "wall", wall);
  await map.click();
  await page.locator("#bird-team .is-you").waitFor();
  assert.equal(await page.locator("#minimap-frame").getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Escape");
  await map.waitFor();
  assert.equal(await page.evaluate(() => lab.view), "game");
  await page.keyboard.press("Escape");
  await map.waitFor({ state: "hidden" });
  await page.keyboard.press("Escape");
  await map.waitFor();

  await page.setViewportSize({ width: 896, height: 580 });
  Object.assign(w.players[0], { x: coord(COLS - 2), y: coord(1) });
  await page.evaluate((w) => lab.launch(w), w);
  await page.waitForFunction(() => {
    const p = lab.game.w.players[0];
    return (
      lab.arena.screenPoint(p.x, p.y).x + 25 <
      document.getElementById("minimap-frame").getBoundingClientRect().left
    );
  });
  await pin(page, "wall", wall, false);
  console.log("PASS minimap locations, build input, pause, restart and corner clearance");
}

// Real hits and the simulation clock must continue while all combat input
// (including input held as the map opened) is suppressed.
export async function checkBirdView(page) {
  const game = new Game([1], 435);
  const { w } = game;
  Object.assign(w, { wave: 8, intermission: 0, spawning: 2, countdown: 1800 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate((w) => lab.launch(w), w);
  await page.waitForFunction(() => lab.controls.cleared === 7);
  const field = page.locator("#bird-map");
  const press = (key) => page.keyboard.press(key);
  await press("8");
  await page.keyboard.down("d");
  await page.mouse.move(840, 340);
  await page.mouse.down();
  await page.waitForFunction((x) => lab.game.w.players[0].x > x, w.players[0].x);
  await press("v");
  await field.waitFor();
  const stats = () =>
    page.evaluate(() => {
      const w = lab.game.w;
      const { x, y, rounds, barricades, grenades, slot } = w.players[0];
      return { x, y, rounds, barricades, grenades, slot, walls: w.walls.length, selected: lab.controls.slot };
    });
  const start = await stats();
  const before = await page.evaluate(() => lab.game.w.tick);
  await page.mouse.up();
  for (const key of ["w", "a", "s", "b", "x", "q", "g", "m", "Space", "BracketRight"]) await press(key);
  await page.mouse.wheel(0, 200);
  await field.click({ button: "right" });
  assert.equal(await page.locator(".team-order").count(), 0);
  await page.keyboard.up("d");
  await field.click({ position: { x: 1, y: 1 } });
  await page.waitForFunction(() => document.querySelector("#bird-hint")?.textContent.includes("Attack A1"));
  await page.waitForFunction((t) => lab.game.w.tick > t + 18, before);
  await press("2");
  const { width, height } = await field.boundingBox();
  await field.click({ position: { x: width - 2, y: height - 2 } });
  await page.waitForFunction(() => document.querySelector("#bird-hint")?.textContent.includes("Defend G5"));
  assert.deepEqual(await page.locator(".team-order").allTextContents(), ["Defend G5 · You"]);
  assert.deepEqual(await stats(), start);
  assert.equal(await page.locator("#equipment").isVisible(), false);
  assert.equal(await page.locator("#pause").isVisible(), false);
  await press("v");
  await field.waitFor({ state: "hidden" });
  await page.keyboard.down("a");
  await page.waitForFunction((x) => lab.game.w.players[0].x < x, start.x);
  await page.keyboard.up("a");
  assert.equal((await stats()).rounds, start.rounds);
  game.spawnAt(CY * COLS + CX + 1, w.nextId++, 0, 0);
  w.zombies[0].delay = 500;
  await page.evaluate((w) => lab.launch(w), w);
  await press("v");
  await field.waitFor();
  assert.equal(await page.locator(".team-order").count(), 0);
  await page.evaluate(() => {
    lab.game.w.players[0].inv = 0;
    lab.game.w.zombies[0].delay = 1;
  });
  await page.waitForFunction(() => Number(document.getElementById("bird-hp").innerText) < 100);
  assert.ok(await field.isVisible());
  await page.evaluate(() => Object.assign(lab.game.w.players[0], { inv: 0, health: 1 }));
  await page.waitForFunction(() => lab.game.w.over);
  await field.waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => lab.game.w.players[0].health), 0);
  console.log("PASS bird view control lock, order placement, resume, real damage, death and rematch");
}
