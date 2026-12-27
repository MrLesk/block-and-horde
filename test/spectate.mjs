// Real co-op cameras. One host, three backups and a touch-only guest.
import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { pin } from "./minimap.mjs";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { Game, coord, MINIGUN, BAZOOKA, W, COLS, CX, CY } from "../src/game.ts";
import { cameraOrigin } from "../src/camera.ts";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL);
const relay = process.argv.includes("--loopback-turn");
const server = relay
  ? await (await import("./turn/index.mjs")).loopbackRelay()
  : await serve({ test: true, port: 0 });
const browser = await chromium.launch(relay ? { args: ["--allow-loopback-in-peer-connection"] } : {});
const kit = process.env.WEBKIT_PATH && (await webkit.launch({ executablePath: process.env.WEBKIT_PATH }));
const errors = [],
  pages = [];
let invite;
async function join(name, touch = false) {
  const page = await (touch && kit ? kit : browser).newPage({
    viewport: touch ? { width: 375, height: 667 } : { width: 1024, height: 672 },
    hasTouch: touch,
    isMobile: touch,
  });
  pages.push(page);
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript((name) => {
    localStorage.setItem("bh-name", name);
    localStorage.setItem("bh-mute", "yes");
  }, name);
  if (relay) await server.install(page, touch);
  await page.goto(invite ?? server.url ?? "http://127.0.0.1:" + server.address().port + "/");
  if (!invite) {
    await page.click("[data-act=coop]");
    await page.click("[data-act=host]");
    await page.waitForFunction(() => lab.room?.ready);
    invite = await page.locator("#invite").inputValue();
  } else {
    await page.click("[data-act=ready]");
    await page.waitForFunction(() => lab.room?.registered && !lab.room.socket);
  }
  assert.equal(await page.evaluate(() => lab.room.id), pages.length);
  return page;
}
const current = (p) => p.evaluate(() => lab.arena.focusedId);
async function focus(page, id) {
  await page.waitForFunction(
    (id) =>
      lab.arena.focusedId === id &&
      !document.getElementById("spectate").hidden &&
      document.getElementById("watch-name").textContent === lab.room.names.label(id),
    id,
  );
  const position = await page.evaluate((id) => {
    const p = lab.game.w.players.find((p) => p.id === id);
    return {
      x: p.x,
      camera: lab.arena.x,
      width: lab.arena.canvas.width,
      hp: p.health,
      owner: lab.room.regions.runtime.view.position.id,
      id: lab.room.id,
    };
  }, id);
  // A just-released movement key can still have a few frames in flight.
  const expected = cameraOrigin(position.x, position.width, W);
  if (position.camera !== expected) await page.waitForFunction((x) => lab.arena.x === x, expected);
  assert.equal(position.owner, position.id);
  assert.equal(await page.locator("#watch-hp").textContent(), String(position.hp));
  assert.equal(await page.locator("#equipment").isVisible(), false);
  assert.equal(await page.locator("#attack").isVisible(), false);
}
async function choose(page, id, touch = false) {
  for (let i = 0; i < 4; i++) {
    const before = await current(page);
    if (before === id) return focus(page, id);
    if (touch) await page.tap("#watch-next");
    else await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      (before) => lab.arena.focusedId !== before && lab.arena.focusedId !== lab.room.id,
      before,
    );
  }
  assert.fail("missed a living teammate");
}
try {
  const host = await join("Alex"),
    friend = await join("Fern"),
    far = await join("Night Runner"),
    other = await join("Ember"),
    mobile = await join("Sam", true);
  const w = new Game([1, 2, 3, 4, 5], 435).w;
  // Leave enough time for the test without changing the combat rules.
  Object.assign(w, { wave: 6, intermission: 0, spawning: 1, countdown: 1800 });
  w.players.forEach((p, i) => {
    p.x = coord([17, 10, COLS - 21, COLS - 9, CX + 1][i]);
    p.y = coord(i === 4 ? CY - 16 : CY);
  });
  w.players[1].belt = w.players[4].belt = 1;
  w.players[2].health = 77;
  await host.evaluate((w) => {
    // Give the three backups a lower ping so local timing cannot put the
    // phone in a backup slot. This test exercises a guest without a worker.
    for (const [id, peer] of lab.room.peers) peer.ms = id === 5 ? 50 : 5;
    lab.launch(w);
  }, w);
  await Promise.all(
    pages.map((p) =>
      p.waitForFunction(
        () => lab.game?.viewOnly && lab.room.regions.running && lab.view === "game" && lab.game.w.tick > 4,
      ),
    ),
  );
  assert.equal(await mobile.evaluate(() => lab.room.regions.runtime.worker), -1);
  if (relay) await server.inspect(mobile, 1, true);
  assert.equal(await host.evaluate(() => !!lab.room.regions.runtime.thread), true);
  for (const p of [host, mobile]) {
    assert.ok(!(await p.evaluate(() => lab.game.w.players.some((player) => player.id === 3))));
    await pin(p, "ally", w.players[2]);
    await pin(p, "wall", { x: coord(CX), y: coord(CY - 5) });
  }
  // One final minigun round. The HUD, simulation and next input must agree.
  await friend.keyboard.press("6");
  assert.equal(await friend.evaluate(() => lab.controls.gun), MINIGUN);
  await friend.mouse.click(705, 320);
  await friend.waitForFunction(
    (slot) => lab.controls.gun === slot && lab.game.w.players[0].slot === slot,
    BAZOOKA,
  );
  assert.equal(await friend.locator("#item").textContent(), "Bazooka");
  assert.equal(await friend.locator("#amount").textContent(), "5 / 5");
  assert.match(await friend.locator("#hint").textContent(), /Switched to Bazooka/);
  await pickTool(mobile, 9);
  const stick = await mobile.locator("#attack").boundingBox();
  await mobile.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2);
  await mobile.mouse.down();
  await mobile.mouse.move(stick.x + stick.width - 6, stick.y + stick.height / 2);
  await mobile.waitForFunction(
    (slot) => lab.controls.gun === slot && lab.game.w.players[0].slot === slot,
    BAZOOKA,
  );
  await mobile.mouse.up();
  await mobile.waitForFunction(() => lab.game.w.players[0].cool === 0);
  assert.equal(await mobile.locator("#amount").textContent(), "5 / 5");
  assert.equal(await mobile.evaluate(() => lab.controls.aiming), null);
  console.log("PASS last shot selected the loaded bazooka on desktop and mobile");
  const hurt = (id) =>
    host.evaluate(async (id) => {
      await lab.room.regions.runtime.audit({ id, health: 0 });
    }, id);
  await host.keyboard.press("KeyB");
  await hurt(1);
  await hurt(5);
  await Promise.all(
    [host, mobile].map(async (p) => {
      await p.locator("#death").waitFor();
      assert.equal(await p.locator("#death-title").textContent(), "You died");
      assert.equal(await p.locator("#death-timer").textContent(), "Spectating in 4s");
      assert.equal(await p.locator("#spectate").isVisible(), false);
      assert.equal(await p.locator("#equipment").isVisible(), false);
      assert.equal(await p.locator("#attack").isVisible(), false);
      await p.keyboard.press("ArrowRight");
      if (process.env.SPECTATE_PREVIEWS)
        await p.screenshot({
          path: process.env.SPECTATE_PREVIEWS + (p === host ? "/died.png" : "/died-phone.png"),
        });
      for (const n of [3, 2, 1]) {
        await p.waitForFunction(
          (n) => document.querySelector("#death-timer").textContent === "Spectating in " + n + "s",
          n,
        );
        assert.equal(
          await p.evaluate(
            () => lab.arena.focusedId === lab.room.id && !lab.room.regions.runtime.view.raw.watching,
          ),
          true,
        );
      }
      await p.locator("#death").waitFor({ state: "hidden" });
    }),
  );
  console.log("PASS four-second death countdown stays on your character, including early arrow input");
  for (const p of [host, mobile]) {
    await p.locator("#watch-next").waitFor();
    await p.waitForFunction(
      () => lab.arena.focusedId !== lab.room.id && lab.arena.focusedId !== 1 && lab.arena.focusedId !== 5,
    );
  }
  await choose(host, 2);
  await host.keyboard.press("ArrowLeft");
  await focus(host, 4);
  await host.keyboard.press("ArrowRight");
  await focus(host, 2);
  await host.click("#watch-next");
  await focus(host, 3);
  await choose(mobile, 3, true);
  await pin(host, "down", w.players[4]);
  await pin(mobile, "down", w.players[0]);
  await pin(mobile, "you", w.players[4]);
  assert.equal(
    await mobile.evaluate(() =>
      document
        .querySelector("#watch-name")
        .dispatchEvent(new Event("contextmenu", { cancelable: true, bubbles: true })),
    ),
    false,
  );
  await mobile.tap("#watch-prev");
  await focus(mobile, 2);
  await mobile.tap("#watch-next");
  await focus(mobile, 3);
  if (process.env.SPECTATE_PREVIEWS) {
    for (const [file, p] of [
      ["desktop", host],
      ["phone", mobile],
    ])
      await p.screenshot({ path: process.env.SPECTATE_PREVIEWS + "/" + file + ".png" });
  }
  await mobile.setViewportSize({ width: 320, height: 568 });
  const panel = await mobile.locator("#spectate").boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= 320 && panel.y + panel.height <= 568);
  assert.ok((await mobile.locator("#watch-next").boundingBox()).width >= 44);
  if (process.env.SPECTATE_PREVIEWS)
    await mobile.screenshot({ path: process.env.SPECTATE_PREVIEWS + "/small.png" });
  await mobile.setViewportSize({ width: 667, height: 375 });
  await mobile.tap("#watch-next");
  await focus(mobile, 4);
  await mobile.tap("#watch-prev");
  await focus(mobile, 3);
  // The other survivor stands under the corner of the unscaled map.
  await mobile.waitForFunction(() => {
    const p = lab.game.w.players.find((p) => p.id === 4);
    if (!p) return false;
    const { x, y } = lab.arena.screenPoint(p.x, p.y);
    const map = document.getElementById("minimap-frame").getBoundingClientRect();
    return x + 12 < map.left || y - 28 > map.bottom;
  });
  if (process.env.SPECTATE_PREVIEWS)
    await mobile.screenshot({ path: process.env.SPECTATE_PREVIEWS + "/landscape.png" });
  assert.equal(await host.evaluate(() => lab.game.w.players.some((p) => p.id === 2)), false);
  await host.keyboard.press("KeyG");
  await host.keyboard.press("Digit2");
  await host.mouse.click(560, 330);
  await host.keyboard.press("Escape");
  await host.waitForFunction(() => lab.view === "pause");
  await host.click("[data-act=resume]");
  await focus(host, 3);
  assert.ok(await host.evaluate(() => lab.controls.build));
  console.log("PASS desktop, phone, rotation, pause, controls and distant cameras");
  await hurt(3);
  for (const p of [host, mobile]) await focus(p, 4);
  await other.evaluate(() => lab.room.close());
  await other.close();
  for (const p of [host, mobile, far]) {
    await focus(p, 2);
    await p.locator("#watch-next").waitFor({ state: "hidden" });
  }
  console.log("PASS followed the next survivor after a death and a departure");
  await friend.keyboard.down("KeyD");
  await friend.waitForFunction(() => lab.game.w.players[0].x >= 188);
  await friend.keyboard.up("KeyD");
  await host.waitForFunction(() => document.querySelector("#watch-return").textContent.includes("Reviving"));
  await host.locator("#spectate").waitFor({ state: "hidden" });
  await host.waitForFunction(() => lab.game.w.players[0].health > 0 && lab.arena.focusedId === 1);
  assert.equal(await host.locator("#equipment").isVisible(), true);
  assert.equal(await host.evaluate(() => lab.game.w.players[0].grenades), 6);
  assert.equal(await host.evaluate(() => lab.game.w.players[0].x), coord(17));
  await host.keyboard.down("KeyD");
  await host.waitForFunction((x) => lab.game.w.players[0].x > x, coord(17));
  await host.keyboard.up("KeyD");
  await mobile.tap("#watch-next");
  await focus(mobile, 1);
  console.log("PASS revive progress, control restored, revived player available");
  // A second fall next to a teammate must finish the revive ahead of the camera change.
  await hurt(1);
  await host.locator("#death").waitFor();
  await host.waitForFunction(() => document.getElementById("death-return").textContent.includes("Reviving"));
  await host.locator("#death").waitFor({ state: "hidden" });
  assert.equal(
    await host.evaluate(() => lab.game.w.players[0].health > 0 && lab.arena.focusedId === 1),
    true,
  );
  assert.equal(await host.locator("#spectate").isVisible(), false);
  assert.equal(await host.locator("#equipment").isVisible(), true);
  console.log("PASS a fast revive cancels the countdown");
  await hurt(undefined);
  for (const p of [host, friend, far, mobile]) {
    await p.waitForFunction(() => lab.view === "over");
    assert.equal(await p.locator("#spectate").isVisible(), false);
    assert.equal(await p.locator("#death").isVisible(), false);
  }
  assert.deepEqual(errors, []);
  console.log("PASS team wiped, game over");
} catch (e) {
  console.error(errors);
  for (const page of pages)
    if (!page.isClosed())
      console.error(
        await page
          .evaluate(() => ({
            id: lab.room?.id,
            view: lab.view,
            tick: lab.game?.w.tick,
            watching: document.querySelector("#watch-name")?.textContent,
            focus: lab.arena.focusedId,
            reason: lab.room?.regions.stats.reason,
            players: lab.game?.w.players.map((p) => [p.id, p.x, p.y, p.health, p.slot]),
            hint: document.querySelector("#hint")?.textContent,
          }))
          .catch(() => {}),
      );
  throw e;
} finally {
  await browser.close();
  await kit?.close();
  await server.close();
}
