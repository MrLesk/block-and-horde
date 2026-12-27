import assert from "node:assert/strict";
import { CY, WALK_STEP, coord } from "../src/game.ts";

export async function checkKeyboard(a) {
  const command = () => a.evaluate(() => lab.controls.read(lab.game.w.players[0]));
  // Hold into the top wall and omit W's release. A new direction wins,
  // even when an old repeat arrives or WASD and arrows are mixed.
  await a.keyboard.down("KeyW");
  const stop = coord(CY - 4);
  await a.waitForFunction((y) => lab.game.w.players[0].y === y, stop);
  await a.keyboard.down("KeyS");
  await a.keyboard.down("KeyW");
  await a.waitForFunction((y) => lab.game.w.players[0].y > y, stop + WALK_STEP);
  assert.equal((await command()).dy, 1);
  await a.keyboard.up("KeyS");
  assert.equal((await command()).dy, 0);
  await a.keyboard.up("KeyW");
  await a.keyboard.down("ArrowLeft");
  await a.keyboard.down("KeyW");
  await a.keyboard.down("KeyD");
  await a.keyboard.down("ArrowDown");
  const diagonal = await command();
  assert.deepEqual([diagonal.dx, diagonal.dy], [1, 1]);
  await a.keyboard.up("KeyD");
  await a.keyboard.up("ArrowDown");
  const stopped = await command();
  assert.deepEqual([stopped.dx, stopped.dy], [0, 0]);
  await a.keyboard.up("ArrowLeft");
  await a.keyboard.up("KeyW");
  await a.keyboard.down("KeyW");
  await a.keyboard.press("Meta");
  assert.equal((await command()).dy, 0);
  await a.keyboard.up("KeyW");
  // Once W establishes a repeat stream, silence can release it even
  // without a reversal. Never time out silent keyboards or diagonals.
  const repeats = async () => {
    for (let i = 0; i < 4; i++) {
      await a.waitForTimeout(38);
      await a.keyboard.down("KeyW");
    }
    assert.equal((await command()).dy, -1);
  };
  await a.keyboard.down("KeyW");
  await a.waitForTimeout(750);
  assert.equal((await command()).dy, -1);
  await repeats();
  await a.waitForFunction(() => lab.controls.read(lab.game.w.players[0]).dy === 0);
  await a.keyboard.up("KeyW");
  await a.keyboard.down("KeyW");
  await repeats();
  await a.keyboard.down("KeyD");
  await a.waitForTimeout(750);
  const held = await command();
  assert.deepEqual([held.dx, held.dy], [1, -1]);
  await a.keyboard.up("KeyD");
  await a.keyboard.up("KeyW");
  await a.keyboard.down("ArrowLeft");
  await a.evaluate(() => {
    // Drop the blur event but let the browser report loss of focus.
    Object.defineProperty(document, "hasFocus", { value: () => false, configurable: true });
  });
  assert.equal((await command()).dx, 0);
  await a.evaluate(() => delete document.hasFocus);
  await a.keyboard.up("ArrowLeft");
  await a.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 1, intermission: 0, spawning: 1, countdown: 1000 });
  });
  await a.keyboard.down("KeyD");
  await a.keyboard.down("ArrowDown");
  const path = await a.evaluate(() => {
    const p = lab.game.w.players[0];
    const path = [[p.x, p.y]];
    lab.game.w.spawning = 0;
    for (let i = 0; i < 6; i++) {
      if (i === 3) {
        lab.game.w.zombies = [];
        lab.game.crowd.fill(0);
        lab.game.w.spawning = 0;
      }
      lab.step();
      path.push([p.x, p.y]);
    }
    return path;
  });
  for (let i = 1; i < path.length; i++) {
    assert.deepEqual(
      path[i],
      path[i - 1].map((v) => v + 2),
      "no missed step at either wave boundary",
    );
  }
  await a.keyboard.up("KeyD");
  assert.equal((await command()).dy, 1);
  await a.keyboard.up("ArrowDown");
  assert.equal((await command()).dy, 0);
  // The desktop inventory leaves the center open for aiming. All
  // targets stay clickable and clear of the active ammo and key hints.
  const original = a.viewportSize();
  for (const [width, height] of [
    [1280, 720],
    [1141, 715],
    [960, 550],
    [720, 480],
  ]) {
    await a.setViewportSize({ width, height });
    await a.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    );
    const fit = await a.evaluate(() => {
      const rect = (id) => document.getElementById(id).getBoundingClientRect();
      const row = rect("action-row"),
        groups = rect("action-groups"),
        stock = rect("picker");
      const hints = document.getElementById("action-hints");
      return {
        aligned: groups.top === stock.top && row.top >= stock.bottom,
        separate: groups.right <= stock.left && stock.right <= innerWidth && row.top > innerHeight / 2,
        fits: hints.scrollWidth <= hints.clientWidth + 1,
        targets: [...document.querySelectorAll("#action-row .tool")].filter((button) => {
          const b = button.getBoundingClientRect();
          return (
            b.width >= 40 &&
            b.bottom <= innerHeight &&
            button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
          );
        }).length,
      };
    });
    assert.deepEqual(
      fit,
      { aligned: true, separate: true, fits: true, targets: 8 },
      "desktop inventory at " + width,
    );
  }
  await a.setViewportSize(original);
  await a.evaluate(() => lab.launch());
}
