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
  const rect = await map.boundingBox();
  assert.equal(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x + 10, y + 10).id, rect),
    "arena",
  );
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
