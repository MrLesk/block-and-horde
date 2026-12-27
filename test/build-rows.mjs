import assert from "node:assert/strict";
import { S, COLS, CX, CY, equipment, BARRICADE, FORTIFIED } from "../src/game.ts";

// Use the rendered canvas bounds, including the portrait camera crop.
export function tileAt(page, x, y, origin) {
  return page.evaluate(
    ([dx, dy, origin]) => {
      const { arena, game } = lab;
      const rect = arena.canvas.getBoundingClientRect();
      const p = origin ?? game.w.players[0];
      return {
        x: rect.left + ((p.x + dx - arena.x) * rect.width) / arena.canvas.width,
        y: rect.top + ((p.y + dy - arena.y) * rect.height) / arena.canvas.height,
      };
    },
    [x * S, y * S, origin],
  );
}

export async function desktopRows(page) {
  const capacity = equipment[BARRICADE].capacity;
  const waitBuilt = (n) =>
    page.waitForFunction((left) => lab.game.w.players[0].barricades === left, capacity - n);
  const move = async (x, y) => {
    const p = await tileAt(page, x, y);
    await page.mouse.move(p.x, p.y);
  };
  await page.keyboard.press("b");
  await move(-3, -2);
  await page.mouse.down();
  await waitBuilt(1);
  await move(3, -2);
  await move(-3, -2);
  await page.mouse.up();
  await waitBuilt(7);
  assert.deepEqual(
    await page.evaluate(() => lab.game.w.walls.slice(-7).map((w) => [w.x, w.y])),
    Array.from({ length: 7 }, (_, i) => [CX - 3 + i, CY - 2]),
  );
  await page.keyboard.press("b");
  await page.keyboard.press("2");
  await move(-2, 2);
  await page.mouse.down({ button: "right" });
  await move(0, 2);
  await page.mouse.up({ button: "right" });
  await waitBuilt(10);
  assert.equal(await page.locator("#item").textContent(), "Uzi");
  assert.equal(await page.evaluate(() => lab.controls.manual), false);
  // A blur during a hold must not keep building under the cursor.
  await move(1, 2);
  await page.mouse.down({ button: "right" });
  await waitBuilt(11);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await move(2, 2);
  await page.mouse.up({ button: "right" });
  const tick = await page.evaluate(() => lab.game.w.tick);
  await page.waitForFunction((n) => lab.game.w.tick >= n + 3, tick);
  assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), capacity - 11);

  // Repair uses the target type even while another tool is selected.
  await page.keyboard.press("b");
  await page.keyboard.press("2");
  const target = await tileAt(page, 2, 2);
  await page.mouse.click(target.x, target.y);
  const fortified = equipment[FORTIFIED].capacity;
  await page.waitForFunction((n) => lab.game.w.players[0].fortified === n, fortified - 1);
  await page.evaluate(() => (lab.game.w.walls.at(-1).hp = 1));
  await page.keyboard.press("1");
  await page.waitForFunction(() => document.getElementById("resource").textContent === "Repair");
  assert.equal(await page.locator("#item").textContent(), "Fortified wall");
  assert.equal(await page.locator("#amount").textContent(), fortified - 1 + " left");
  await page.mouse.click(target.x, target.y);
  await page.waitForFunction((n) => lab.game.w.players[0].fortified === n, fortified - 2);
  assert.equal(await page.evaluate(() => lab.game.w.players[0].barricades), capacity - 11);
  assert.equal(await page.evaluate(() => lab.game.w.walls.at(-1).hp), 1000);
  await page.waitForFunction(() => document.getElementById("resource").textContent === "Build");
  assert.equal(await page.locator("#item").textContent(), "Barricade");

  // With every item unlocked, buttons, shortcuts and cycling must agree.
  await page.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 16, intermission: 0, spawning: 1, countdown: 99999 });
    lab.game.w.players[0].shells = 1;
  });
  await page.locator('#action-row [data-tool="11"]:not(.locked)').waitFor();
  const selected = () => page.locator("#item").textContent();
  const weapons = ["Pistol", "Uzi", "Grenade", "Shotgun", "Bazooka", "Minigun", "Flamethrower", "Sniper", "Grenade Launcher"];
  const defenses = ["Barricade", "Fortified wall", "Spike wall", "Blast wall", "Turret", "Snare", "Salvage"];
  for (const names of [weapons, defenses]) {
    for (const [i, name] of names.entries()) {
      await page.keyboard.press(String(i + 1));
      assert.equal(await selected(), name);
    }
    for (const name of names) {
      await page.keyboard.press("BracketRight");
      assert.equal(await selected(), name);
    }
    await page.keyboard.press("b");
  }
  await page.keyboard.press("Numpad4");
  assert.equal(await selected(), "Shotgun");
  await page.mouse.click(830, 340);
  await page.waitForFunction(() => document.getElementById("item").textContent === "Uzi");
  assert.deepEqual(
    await page.evaluate(() => {
      const { slot, gun, shells, rockets, belt } = lab.game.w.players[0];
      return [slot, gun, shells, rockets, belt];
    }),
    [1, 1, 0, 5, 180],
  );
  await page.keyboard.press("KeyR");
  await page.waitForFunction(() => lab.game.w.players[0].cool === 0);
  await page.evaluate(([cols, x, y]) => {
    const g = lab.game;
    g.w.spawning = 9;
    for (let i = 0; i < 9; i++) {
      g.spawnAt(x + 3 + 2 * i + y * cols, g.w.nextId++, g.w.spawned++, 0);
      g.w.zombies.at(-1).delay = 300;
    }
  }, [COLS, CX, CY]);
  // Aim at the walkers' bodies, seven pixels above the center of the tile.
  const aim = await tileAt(page, 12, -7 / S);
  await page.mouse.click(aim.x, aim.y);
  await page.waitForFunction(() => lab.game.w.players[0].rounds === 11);
  assert.deepEqual(
    await page.evaluate(() => lab.game.w.zombies.map((z) => z.x)),
    [CX + 19],
    "one sniper round leaves only the ninth zombie",
  );
  await page.evaluate(() => lab.launch());
  console.log("Desktop drag, right-drag, interruption, gear shortcuts, shotgun fallback and sniper passed");
}
