import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { chromium, firefox, webkit } from "playwright";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { serve } from "../scripts/serve.mjs";
import { checkKeyboard } from "./keyboard.mjs";
import { checkCrowns } from "./crowns.mjs";
import { desktopRows } from "./build-rows.mjs";
import { crowd } from "./crowd.mjs";
import { badges } from "../src/connection.ts";
import { GAME_VERSION } from "../src/version.ts";
import {
  BARRICADE,
  BAZOOKA,
  LAUNCHER,
  BLAST_WALL,
  COLS,
  CX,
  FORTIFIED,
  SNARE,
  S,
  SPIKES,
  coord,
  equipment,
} from "../src/game.ts";

const defenseLeft = (kind, spent = 0) => equipment[kind].capacity - spent + " left";

const server = await serve({ port: 0, test: "previous" });
const url = "http://127.0.0.1:" + server.address().port + "/";
const build = pathToFileURL(resolve("dist/index.html")).href;
const browser = await { chromium, firefox, webkit }[process.env.BROWSER ?? "chromium"].launch();
const errors = [];
async function tab(address = url, touch = false) {
  const context = await browser.newContext({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    hasTouch: touch,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => {
    errors.push(err.message);
    console.error(err);
  });
  await page.goto(address);
  if (address === url) await page.waitForFunction(() => window.lab?.view === "home");
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const click = (p, action) =>
  p
    .locator('[data-act="' + action + '"]:visible')
    .first()
    .click();
const view = (p, name) => p.waitForFunction((label) => window.lab.view === label, name);
const versions = (p) => p.locator(".game-version:visible").allTextContents();
const exitLabel = (p) => p.locator('#panel [data-act="home"]').textContent();
const hp = (p) => p.evaluate(() => lab.game.w.players[0].health);
async function same(a, b) {
  await b.waitForFunction((t) => lab.game?.w.tick === t, await a.evaluate(() => lab.game.w.tick));
  assert.equal(await a.evaluate(() => lab.checksum), await b.evaluate(() => lab.checksum));
}

try {
  const file = await tab(build);
  assert.equal(await file.evaluate(() => typeof window.lab), "undefined");
  assert.deepEqual(await versions(file), ["v" + GAME_VERSION]);
  await click(file, "help");
  assert.deepEqual(await versions(file), []);
  await click(file, "back");
  await click(file, "solo");
  await file.locator("#arena").waitFor({ state: "visible" });
  assert.deepEqual(await versions(file), []);
  assert.equal(await file.locator("#item").textContent(), "Pistol");
  assert.equal(await file.locator("#amount").textContent(), "∞");
  await file.locator("#notice small").waitFor();
  assert.equal(await file.locator("#number").textContent(), "Wave 01");
  assert.equal(await file.locator("#notice small").textContent(), "Build barricades!");
  assert.ok(await file.locator("#skip").isHidden());
  await file.keyboard.press("b");
  assert.equal(await file.locator("#amount").textContent(), defenseLeft(BARRICADE));
  assert.equal(
    await file.locator('.tool[data-tool="2"] .tool-count').textContent(),
    String(equipment[BARRICADE].capacity),
  );
  assert.equal(
    await file.locator('.tool[data-tool="3"] .tool-count').textContent(),
    String(equipment[FORTIFIED].capacity),
  );
  await file.keyboard.press("b");
  await file.keyboard.down("Space");
  await file.waitForFunction(() => Number(document.getElementById("kills").innerText) > 0, null, {
    timeout: 65_000,
  });
  await file.keyboard.up("Space");
  await file.keyboard.press("Escape");
  assert.equal(
    await file
      .locator("#heading")
      .innerText()
      .then((s) => s.toLowerCase()),
    "paused",
  );
  assert.equal(await exitLabel(file), "Back to menu");
  assert.deepEqual(await versions(file), ["v" + GAME_VERSION]);
  await click(file, "home");
  assert.deepEqual(await versions(file), ["v" + GAME_VERSION]);
  await click(file, "coop");
  await click(file, "host");
  await file.locator("#invite").waitFor();
  assert.match(await file.locator("#invite").inputValue(), /#room=[A-Z2-9]{6}$/);
  assert.equal(await file.locator("#invite-qr").count(), 0);
  await click(file, "start");
  await file.locator("#hud.opening").waitFor();
  await click(file, "pause");
  const soloRoom = file.url();
  assert.match(soloRoom, /#room=[A-Z2-9]{6}&match=[A-Z2-9]{12}$/);
  await file.reload();
  await file.locator('[data-act="restart"]').waitFor();
  assert.equal(file.url(), soloRoom);
  await click(file, "home");
  assert.equal(file.url(), build);
  await click(file, "coop");
  await click(file, "host");
  const friend = await file.context().newPage();
  friend.setDefaultTimeout(7500);
  await friend.goto(await file.locator("#invite").inputValue());
  await friend.click("[data-act=ready]");
  await file.waitForFunction(() => document.getElementById("players").textContent === "2 players ready");
  assert.equal(await exitLabel(file), "Cancel game");
  assert.equal(await exitLabel(friend), "Back to main menu");
  await click(file, "start");
  await friend.locator("#arena").waitFor({ state: "visible" });
  await friend.close();
  await file.close();
  console.log("Offline bundle, help, solo combat, local invite and pause passed");

  const a = await tab();
  await click(a, "solo");
  await checkCrowns(a);
  await desktopRows(a);
  const selected = (p, label, amount) =>
    p.waitForFunction(
      ([item, supply]) =>
        document.querySelector("#item").textContent === item &&
        document.querySelector("#amount").textContent === supply &&
        document.querySelector(".tool[aria-pressed=true]").getAttribute("aria-label") === item,
      [label, amount],
    );
  await selected(a, "Pistol", "∞");
  await a.locator("#notice small").waitFor();
  assert.equal(await a.locator("#number").textContent(), "Wave 01");
  assert.equal(await a.locator("#left").textContent(), "38 left");
  const command = () => a.evaluate(() => lab.controls.read(lab.game.w.players[0]));
  await checkKeyboard(a);
  // The left button can be released without a pointerup while the right is down.
  await a.mouse.move(840, 350);
  await a.mouse.down();
  assert.equal((await command()).fire, 1);
  await a.mouse.down({ button: "right" });
  await a.mouse.up();
  assert.equal((await command()).fire, 0);
  await a.mouse.up({ button: "right" });
  assert.equal((await command()).fire, 0);

  // If capture is interrupted, the final pointerup can land over another element.
  await a.evaluate(() => {
    const canvas = lab.arena.canvas;
    canvas.addEventListener("gotpointercapture", (e) => canvas.releasePointerCapture(e.pointerId), {
      once: true,
    });
  });
  await a.mouse.down();
  await a.mouse.move(820, 350);
  await a.locator("#pause").hover();
  assert.equal((await command()).fire, 0);
  await a.mouse.up();
  assert.equal((await command()).fire, 0);
  assert.ok(await a.locator("#skip").isHidden());
  await a.mouse.click(640, 450, { button: "right" });
  await a.waitForFunction(
    (n) => lab.game.w.players[0].barricades === n && lab.game.w.walls.length === 22,
    equipment[BARRICADE].capacity - 1,
  );
  await a.keyboard.press("Escape");
  const pausedTick = await a.evaluate(() => lab.game.w.tick);
  await a.waitForTimeout(140);
  assert.equal(await a.evaluate(() => lab.game.w.tick), pausedTick);
  await click(a, "resume");
  await a.keyboard.press("Enter");
  await a.waitForFunction(() => lab.game?.w.wave === 1 && lab.game.w.zombies.length > 0);
  assert.equal(await a.evaluate(() => lab.game.w.players[0].barricades), equipment[BARRICADE].capacity - 1);
  await a.mouse.move(640, 450);
  await a.keyboard.press("x");
  await a.waitForFunction((n) => lab.game.w.players[0].barricades === n, equipment[BARRICADE].capacity);
  assert.equal(await a.locator("#action-row .tool:not(.locked)").count(), 3);
  assert.deepEqual(
    await a
      .locator("#action-row .tool")
      .evaluateAll((buttons) =>
        buttons.map((b) => [b.querySelector("kbd").textContent, b.getAttribute("aria-keyshortcuts")]),
      ),
    ["1", "2", "3 G", "4", "5", "6", "7", "8 R", "9"].map((keys) => [keys[0], keys]),
  );
  for (const key of ["4", "5", "6", "7", "8", "r", "9", "0"]) await a.keyboard.press(key);
  await selected(a, "Pistol", "∞");
  for (const [key, slot] of [
    ["1", 0],
    ["2", 1],
    ["3", 4],
  ]) {
    await a.keyboard.press(key);
    await a.keyboard.press("KeyE");
    assert.equal(await a.evaluate(() => lab.controls.slot), slot);
  }
  await a.keyboard.press("KeyQ");
  await selected(a, "Uzi", "60 / 60");
  await a.keyboard.press("1");
  await a.keyboard.press("b");
  await a.keyboard.press("2");
  await selected(a, "Fortified wall", defenseLeft(FORTIFIED));
  await a.mouse.wheel(0, -100);
  await selected(a, "Barricade", defenseLeft(BARRICADE));
  await a.mouse.wheel(0, 100);
  await selected(a, "Fortified wall", defenseLeft(FORTIFIED));
  await a.mouse.wheel(0, 100);
  await selected(a, "Snare", defenseLeft(SNARE));
  await a.mouse.wheel(0, 100);
  await selected(a, "Salvage", "Recover");
  await a.mouse.wheel(0, 100);
  await selected(a, "Barricade", defenseLeft(BARRICADE));
  await a.keyboard.press("b");
  await selected(a, "Pistol", "∞");
  await a.keyboard.press("BracketLeft");
  await selected(a, "Grenade", "6 / 6");
  await a.mouse.move(660, 350);
  await a.mouse.down();
  await a.waitForFunction(() => lab.game.w.grenades.length === 1);
  await a.waitForFunction(() => lab.arena.bursts.length === 1);
  await a.mouse.up();
  await selected(a, "Grenade", "5 / 6");
  await a.keyboard.press("BracketRight");
  await selected(a, "Pistol", "∞");
  await a.keyboard.press("BracketRight");
  await selected(a, "Uzi", "60 / 60");
  await a.mouse.click(830, 340);
  await a.waitForFunction(() => lab.arena.aim.has(1));
  await selected(a, "Uzi", "59 / 60");
  await a.mouse.move(650, 380);
  await a.keyboard.press("KeyG");
  for (let left = 4; left > 0; left--) {
    await a.waitForFunction((n) => lab.game.w.players[0].grenades === n, left);
    if (left > 1) await a.keyboard.press("KeyG");
  }
  await selected(a, "Uzi", "59 / 60");
  await a.keyboard.press("3");
  await selected(a, "Grenade", "1 / 6");
  await a.mouse.click(650, 380);
  await selected(a, "Uzi", "59 / 60");
  assert.equal(await a.locator('.tool[data-tool="4"]').isDisabled(), true);
  await a.keyboard.press("1");
  await a.keyboard.press("BracketLeft");
  await selected(a, "Uzi", "59 / 60");
  await a.keyboard.press("b");
  await selected(a, "Barricade", defenseLeft(BARRICADE));
  await a.keyboard.press("KeyB");
  await selected(a, "Uzi", "59 / 60");
  await a.locator('.tool[data-tool="0"]').click();
  await selected(a, "Pistol", "∞");
  await a.keyboard.down("KeyD");
  await a.waitForFunction((x) => lab.game.w.players[0].x >= x, coord(CX + 1));
  await a.keyboard.up("KeyD");
  await a.keyboard.press("KeyB");
  await a.mouse.click(640, 365);
  await a.waitForFunction(() => document.querySelector("#hint").textContent === "Space blocked");
  await a.mouse.move(640, 285);
  await a.keyboard.press("KeyQ");
  await a.mouse.click(640, 285);
  await a.waitForFunction((n) => lab.game.w.players[0].barricades === n, equipment[BARRICADE].capacity - 1);
  assert.equal(
    await a.evaluate(() => {
      const wall = lab.game.w.walls.at(-1);
      return lab.game.barriers.filter((b) => b === wall).length;
    }),
    1,
  );
  await a.keyboard.press("KeyE");
  await selected(a, "Barricade", defenseLeft(BARRICADE, 1));
  assert.equal(await a.evaluate(() => lab.game.w.players[0].barricades), equipment[BARRICADE].capacity - 1);
  await a.keyboard.press("KeyX");
  await a.waitForFunction((n) => lab.game.w.players[0].barricades === n, equipment[BARRICADE].capacity);
  await selected(a, "Barricade", defenseLeft(BARRICADE));
  await a.keyboard.press("Escape");
  await a.keyboard.press("Escape");
  await view(a, "pause");
  const t = await a.evaluate(() => lab.game.w.tick);
  await a.waitForTimeout(140);
  assert.equal(await a.evaluate(() => lab.game.w.tick), t);
  await click(a, "restart");
  await view(a, "game");
  await selected(a, "Pistol", "∞");
  assert.equal(await hp(a), 100);
  assert.equal(await a.locator('.tool[data-tool="4"] .tool-count').textContent(), "6");
  await a.waitForFunction(() => lab.game?.w.wave === 1);
  await a.evaluate(() => (lab.game.w.players[0].ammo = 1));
  await a.keyboard.press("2");
  await selected(a, "Uzi", "1 / 60");
  await a.mouse.click(830, 340);
  await selected(a, "Pistol", "∞");
  assert.equal(await a.locator('.tool[data-tool="1"]').isDisabled(), true);
  await a.keyboard.press("BracketRight");
  await selected(a, "Grenade", "6 / 6");
  await a.keyboard.press("BracketLeft");
  await selected(a, "Pistol", "∞");
  await a.waitForFunction(() => lab.game.w.over, null, { timeout: 90_000 });
  await view(a, "over");
  assert.equal(await exitLabel(a), "Back to menu");
  await click(a, "restart");
  await view(a, "game");
  await selected(a, "Pistol", "∞");
  assert.equal(await a.locator('.tool[data-tool="1"]').isDisabled(), false);
  await a.waitForFunction(() => lab.game?.w.wave === 1);
  assert.equal(await a.evaluate(() => lab.game.w.wave), 1);
  await a.keyboard.down("Space");
  await a.waitForFunction(() => lab.game.w.wave === 2, null, { timeout: 90_000 });
  assert.equal((await command()).fire, 0, "holding Space must not spend the new wave's supplies");
  await a.keyboard.down("Space");
  assert.equal((await command()).fire, 0, "a repeated keydown must not restart a cleared hold");
  await a.locator("#unlock").waitFor({ state: "visible" });
  assert.match(await a.locator("#unlock").textContent(), /Shotgun/);
  assert.equal(await a.locator("#unlock kbd").textContent(), "Fight 4");
  await a.waitForFunction(() => document.getElementById("number").textContent === "Wave 02");
  assert.ok(await a.locator("#skip").isHidden());
  assert.equal(await a.locator("#left").textContent(), "49 left");
  assert.ok(await a.locator("#notice small").isVisible());
  await a.locator("#unlock").click();
  await selected(a, "Shotgun", "20 / 20");
  await a.keyboard.press("BracketRight");
  await selected(a, "Pistol", "∞");
  await a.keyboard.press("BracketLeft");
  await selected(a, "Shotgun", "20 / 20");
  assert.equal(await a.locator("#action-row .tool:not(.locked)").count(), 4);
  await a.waitForFunction(() => lab.game.w.wave === 2);
  await a.keyboard.up("Space");
  await a.keyboard.down("KeyW");
  await a.mouse.move(840, 350);
  await a.mouse.down();
  assert.equal((await command()).dy, -1);
  assert.equal((await command()).fire, 1);
  await a.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  assert.equal((await command()).dy, 0);
  assert.equal((await command()).fire, 0);
  await a.mouse.up();
  await a.keyboard.up("KeyW");
  await a.keyboard.press("Escape");
  await click(a, "home");
  console.log("Movement, live build, salvage, loss, restart and wave change passed");

  const signal = [];
  a.on("websocket", (s) => s.on("framesent", (e) => signal.push(JSON.parse(e.payload).type)));
  await click(a, "coop");
  await click(a, "host");
  await view(a, "lobby");
  const invite = await a.locator("#invite").inputValue();
  assert.equal(await a.locator("#invite-qr").count(), 0, "a loopback link cannot invite another device");
  const code = await a.locator("#code").innerText();
  assert.equal(invite, url + "join/" + code);
  await click(a, "start");
  await a.waitForFunction(() => lab.game?.w.wave === 1);
  await a.keyboard.press("2");
  await a.mouse.click(810, 360);
  await a.waitForFunction(() => lab.game.w.players[0].ammo < 60);
  await a.keyboard.press("1");
  await a.keyboard.down("Space");
  await a.waitForFunction(() => lab.game.w.tick >= 12);
  // Previously shared links still work, even from a tab already showing the game.
  const b = await tab();
  await b.goto(url + "#room=" + code);
  await b.click("[data-act=ready]");
  await view(b, "game");
  assert.equal(b.url(), a.url());
  assert.equal(b.url().split("#")[0], invite);
  assert.match(new URL(b.url()).hash, /^#match=[A-Z2-9]{12}$/);
  await selected(b, "Pistol", "∞");
  assert.ok(await b.evaluate(() => lab.game.w.players[0].ammo < 60));
  await a.waitForFunction(() => lab.game.w.peak === 2);
  await b.keyboard.press("2");
  await selected(b, "Uzi", "60 / 60");
  await b.mouse.click(850, 350);
  await a.waitForFunction(() => lab.game.w.players[1].ammo < 60);
  await b.keyboard.press("3");
  await b.mouse.click(670, 414);
  await a.waitForFunction(() => lab.game.w.grenades[0]?.who === 2);
  await selected(b, "Grenade", "5 / 6");
  await a.waitForFunction(() => lab.arena.bursts.length > 0);
  assert.deepEqual(await a.evaluate(() => lab.game.w.players.map((p) => p.grenades)), [6, 5]);
  await b.keyboard.press("b");
  await b.keyboard.press("2");
  // The starting barricades are north of the guest. Build to the south.
  await b.mouse.click(640, 500);
  await a.waitForFunction(() => lab.game.w.walls.some((wall) => wall.kind === 3));
  await b.keyboard.press("b");
  await selected(b, "Uzi", "59 / 60");
  await b.keyboard.down("KeyD");
  await b.keyboard.down("Space");
  await a.waitForFunction((x) => lab.game.w.players[1].x >= x, coord(CX + 2));
  await b.keyboard.up("KeyD");
  await b.keyboard.up("Space");
  await a.keyboard.up("Space");
  await a.keyboard.press("Escape");
  await view(b, "waiting");
  await same(a, b);
  assert.deepEqual(await versions(b), ["v" + GAME_VERSION]);
  assert.equal(await exitLabel(a), "Leave game");
  assert.equal(await exitLabel(b), "Leave game");
  assert.equal(await a.evaluate(() => lab.room.peers.get(2).channel.readyState), "open");
  await click(b, "home");
  assert.equal(b.url(), url);
  await a.waitForFunction(() => lab.game.w.players.length === 1);
  assert.equal(await a.evaluate(() => lab.game.w.peak), 2);
  await click(a, "resume");
  await a.keyboard.down("Space");
  // Leave just one kill to finish after the remote player's departure.
  await a.evaluate(([cols, size]) => {
    const w = lab.game.w;
    w.spawning = 0;
    w.zombies.length = 1;
    lab.game.crowd.fill(0);
    const p = w.players[0];
    const z = w.zombies[0];
    z.hp = 1;
    lab.game.shift(z, Math.floor(p.y / size) * cols + Math.floor(p.x / size) + 2);
  }, [COLS, S]);
  await a.waitForFunction(() => lab.game.w.wave === 2);
  assert.equal(await a.evaluate(() => lab.game.w.peak), 1);
  await a.keyboard.up("Space");
  await a.keyboard.press("Escape");
  await click(b, "coop");
  await b.locator("#player-name").fill("Blue Fox");
  await b.locator("#join-code").fill(code);
  await click(b, "join");
  await b.click("[data-act=ready]");
  await view(b, "waiting");
  await a.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Blue Fox");
  await same(a, b);
  await click(a, "restart");
  await view(b, "game");
  await selected(b, "Pistol", "∞");
  await b.waitForFunction(() => lab.game.w.wave === 1 && lab.game.w.players.length === 2);
  assert.equal(await b.locator("#skip").isHidden(), true);
  await b.keyboard.press("Enter");
  assert.equal(await b.evaluate(() => lab.game.w.intermission), 0);
  assert.equal(await b.locator("#action-row .tool:not(.locked)").count(), 3);
  // Make one copy wrong and verify that the peers repair it without a restart.
  await b.evaluate(() => (lab.game.w.players[0].barricades = 9999));
  await b.waitForFunction(() => lab.game.w.tick > 65 && lab.game.w.players[0].barricades !== 9999);
  assert.equal(await a.locator("#teammates bdi").textContent(), "Blue Fox");
  // A third player joins as the horde approaches. Keep real channels and simulate only
  // the STUN candidate metadata that a second network would provide.
  const c = await tab();
  await c.goto(invite);
  await c.click("[data-act=ready]");
  await view(c, "game");
  const third = await c.evaluate(() => lab.room.id);
  assert.ok(await c.evaluate(() => lab.game.w.wave === 1 && lab.game.w.tick > 65));
  assert.match(await c.locator("#teammates").textContent(), /Blue Fox/);
  // A guest cannot name another player, including the host.
  await c.evaluate(() => {
    lab.room.send(1, { type: "name", id: 1, name: "Fake" });
    lab.room.send(1, { type: "name", id: lab.room.id, name: "Check" });
  });
  await b.waitForFunction(() => document.querySelector("#teammates").textContent.includes("Check"));
  assert.equal(await b.locator("#teammates bdi").first().textContent(), "P1");
  await c.evaluate(() => lab.room.setProfile(""));
  await b.waitForFunction(() => !document.querySelector("#teammates").textContent.includes("Check"));
  await a.waitForFunction(() => document.querySelectorAll('#teammates [data-path="lan"]').length === 2);
  await a.evaluate(async (id) => {
    const link = lab.room.peers.get(id);
    link.pc.sctp.transport.iceTransport.getSelectedCandidatePair = () => ({
      local: { type: "host", address: "device.local" },
      remote: { type: "srflx" },
    });
    await lab.room.measure(id, link);
  }, third);
  for (const p of [a, b, c]) {
    await p.locator('#teammates [data-path="online"]').waitFor({ state: "visible" });
    assert.equal(await p.locator('#teammates [data-path="lan"]').count(), 1);
    for (const route of ["lan", "online"])
      assert.equal(
        await p.locator(`#teammates [data-path="${route}"] .route-icon path`).getAttribute("d"),
        badges.lan.shape,
      );
    const online = await p.locator('#teammates [data-path="online"]').textContent();
    assert.ok(online.startsWith("P" + (p === c ? 1 : third)));
  }
  await click(a, "pause");
  await view(c, "waiting");
  await same(a, c);
  await same(a, b);
  await click(c, "home");
  await c.close();
  await b.waitForFunction(() => !document.querySelector('#teammates [data-path="online"]'));
  await click(a, "resume");
  await b.waitForFunction(() => lab.game?.w.wave === 1 && lab.game.w.zombies.length > 0);
  await a.keyboard.press("Escape");
  await view(b, "waiting");
  await same(a, b);
  console.log("Live WebRTC invitation, code join, movement, departure, scaling and shared restart passed");
  assert(signal.includes("offer") && signal.every((name) => ["offer", "pulse", "release"].includes(name)));

  // Run the real renderer and two real clients against the same dense snapshot.
  // Rejoining assigns a new ID. Keep the actual players in the stress test.
  const ids = await a.evaluate(() => lab.game.w.players.map((p) => p.id));
  assert.equal(ids[1], await b.evaluate(() => lab.room.id));
  await a.evaluate(([w, cols]) => {
    const g = lab.game;
    lab.game.w = w;
    lab.game.crowd.fill(0);
    lab.game.barriers.fill(undefined);
    lab.game.sources = "";
    for (const z of w.zombies) g.crowd[z.y * cols + z.x] = z.id;
    for (const wall of w.walls) g.indexWall(wall);
    lab.snapshot();
  }, [crowd(ids), COLS]);
  await b.waitForFunction(() => lab.game.w.zombies.length === 1000);
  await same(a, b);
  // Remove signaling and prove the established battle runs without that service.
  await a.evaluate(() => lab.room.socket.close());
  await click(a, "resume");
  await view(b, "game");
  await a.keyboard.down("KeyD");
  await b.keyboard.down("KeyA");
  const measure = (p) =>
    p.evaluate(
      () =>
        new Promise((resolve) => {
          const start = performance.now(),
            at = lab.game.w.tick,
            deltas = [];
          let last = start;
          function frame(t) {
            if (t > last) deltas.push(t - last);
            last = t;
            if (t - start >= 4000) {
              deltas.sort((a, b) => a - b);
              resolve({
                callbacksPerSecond: +((1000 * deltas.length) / (t - start)).toFixed(1),
                updatesPerSecond: +(((lab.game.w.tick - at) * 1000) / (t - start)).toFixed(1),
                p95FrameMs: +deltas[Math.floor(0.95 * deltas.length)].toFixed(1),
                zombies: lab.game.w.zombies.length,
              });
            } else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }),
    );
  const dense = await Promise.all([measure(a), measure(b)]);
  console.table(dense);
  assert(dense.every((r) => r.zombies === 1000 && r.updatesPerSecond >= 27));
  await a.keyboard.up("KeyD");
  await b.keyboard.up("KeyA");
  // Check a real guest burst in the crowd after signaling has disconnected.
  await b.mouse.move(640, 360);
  await b.keyboard.press("KeyG");
  await a.waitForFunction(() => lab.game.w.players[1].kills > 0);
  assert.equal(await a.evaluate(() => lab.game.w.players[1].grenades), 5);
  console.log("Guest grenade cleared", await a.evaluate(() => lab.game.w.players[1].kills), "zombies");
  await b.keyboard.press("6");
  await selected(b, "Minigun", "180 / 180");
  await b.mouse.click(820, 350);
  await a.waitForFunction(() => lab.game.w.players[1].belt < 180);
  await b.keyboard.press("5");
  await selected(b, "Bazooka", "5 / 5");
  await b.mouse.click(820, 350);
  await a.waitForFunction(
    (radius) => lab.arena.bursts.some((f) => f.radius === radius),
    equipment[BAZOOKA].radius,
  );
  await selected(b, "Bazooka", "4 / 5");
  await b.keyboard.press("b");
  await b.keyboard.press("3");
  await selected(b, "Spike wall", defenseLeft(SPIKES));
  await b.keyboard.press("KeyF");
  await selected(b, "Bazooka", "4 / 5");
  await b.keyboard.press("7");
  await selected(b, "Flamethrower", "90 / 90");
  await b.waitForFunction(() => lab.game.w.players[1].cool === 0);
  await b.mouse.click(820, 350);
  await a.waitForFunction(() => lab.game.w.players[1].fuel < 90);
  await b.waitForFunction(() => parseInt(document.querySelector("#amount").textContent) < 90);
  await b.keyboard.press("KeyR");
  await selected(b, "Sniper", "12 / 12");
  await b.waitForFunction(() => lab.game.w.players[1].cool === 0);
  await b.mouse.click(820, 350);
  await a.waitForFunction(() => lab.game.w.players[1].rounds === 11);
  await selected(b, "Sniper", "11 / 12");
  await b.keyboard.press("9");
  await selected(b, "Grenade Launcher", "6 / 6");
  await b.waitForFunction(() => lab.game.w.players[1].cool === 0);
  await b.mouse.click(830, 344);
  await a.waitForFunction((id) => lab.game.w.grenades.some((g) => g.kind === id), LAUNCHER);
  await a.waitForFunction(
    (radius) => lab.arena.bursts.some((f) => f.radius === radius),
    equipment[LAUNCHER].radius,
  );
  await selected(b, "Grenade Launcher", "5 / 6");
  await b.keyboard.press("KeyG");
  await a.waitForFunction(() => lab.game.w.players[1].grenades === 4);
  await selected(b, "Grenade Launcher", "5 / 6");
  await a.keyboard.press("Escape");
  await view(b, "waiting");
  await same(a, b);
  const survivorId = await b.evaluate(() => lab.room.id);
  await click(a, "home");
  await view(b, "pause");
  assert.ok(
    await b.evaluate(
      (id) =>
        lab.room.host &&
        lab.room.id === id &&
        lab.game.w.players.length === 1 &&
        lab.game.w.players[0].id === id &&
        lab.game.w.players[0].drum === 5 &&
        lab.game.w.players[0].grenades === 4,
      survivorId,
    ),
  );
  assert.equal(await b.locator("#heading").textContent(), "Paused");
  await click(b, "home");
  await b.close();
  await a.close();
  console.log("Chunked snapshot, 1,000 active zombies on both peers, host departure passed");

  const touch = await tab(url, true);
  await click(touch, "solo");
  await touch.waitForFunction(() => lab.game?.w.wave === 1);
  await pickTool(touch, 4);
  await selected(touch, "Grenade", "6 / 6");
  await touch.touchscreen.tap(188, 420);
  await selected(touch, "Grenade", "5 / 6");
  await touch.waitForFunction(() => lab.arena.bursts.length === 1);
  await pickTool(touch, 1);
  await selected(touch, "Uzi", "60 / 60");
  await pickTool(touch, 0);
  await selected(touch, "Pistol", "∞");
  await touch.locator("button[data-group=Build]").tap();
  assert.equal(await touch.evaluate(() => lab.controls.build), true);
  await touch.touchscreen.tap(195, 380);
  await touch.waitForFunction(
    (n) => lab.game.w.players[0].barricades === n,
    equipment[BARRICADE].capacity - 1,
  );
  await selected(touch, "Barricade", defenseLeft(BARRICADE, 1));
  await pickTool(touch, 3);
  await selected(touch, "Fortified wall", defenseLeft(FORTIFIED));
  await touch.touchscreen.tap(260, 422);
  await selected(touch, "Fortified wall", defenseLeft(FORTIFIED, 1));
  assert.equal(
    await touch.evaluate(() => lab.game.w.players[0].barricades),
    equipment[BARRICADE].capacity - 1,
  );
  // Fast forward to a real wave-clear event, then use the touch reward and wall.
  await touch.evaluate(() => {
    const g = lab.game;
    g.w.wave = 4;
    g.w.spawning = 0;
    g.w.zombies = [];
    g.crowd.fill(0);
  });
  await touch.locator("#unlock").tap();
  await selected(touch, "Blast wall", defenseLeft(BLAST_WALL));
  await touch.touchscreen.tap(130, 422);
  await touch.waitForFunction(() => lab.game.w.walls.some((wall) => wall.kind === 8));
  await selected(touch, "Blast wall", defenseLeft(BLAST_WALL, 1));
  assert.deepEqual(
    await touch.evaluate(() => {
      const { barricades, fortified, spikes, blastWalls } = lab.game.w.players[0];
      return [barricades, fortified, spikes, blastWalls];
    }),
    [16, 12, 8, 3],
  );
  await pickTool(touch, 6);
  await selected(touch, "Spike wall", defenseLeft(SPIKES));
  await pickTool(touch, 7);
  await selected(touch, "Bazooka", "5 / 5");
  // Keep the only zombie close on the left. Firing elsewhere must never turn
  // toward it, even when it would be in range of the desktop Space shortcut.
  await pickTool(touch, 1);
  await touch.evaluate((cols) => {
    const g = lab.game;
    const p = g.w.players[0];
    const x = Math.floor(p.x / 12) - 2,
      y = Math.floor(p.y / 12);
    const id = g.w.nextId++,
      from = x + y * cols;
    g.w.wave = 5;
    g.w.intermission = 0;
    g.w.spawning = 0;
    g.crowd.fill(0);
    g.crowd[from] = id;
    g.w.zombies = [{ x, y, id, from, hp: 1, delay: 500, kind: 0, moved: 0, hit: 0 }];
    lab.arena.aim.clear();
  }, COLS);
  const attack = await touch.locator("#attack").boundingBox();
  const aimAt = (x, y) => touch.mouse.move(attack.x + attack.width / 2 + x, attack.y + attack.height / 2 + y);
  await touch.keyboard.down("Space");
  await touch.waitForTimeout(170);
  await touch.keyboard.up("Space");
  assert.equal(await touch.evaluate(() => lab.arena.aim.size), 0);
  await touch.locator("button[data-group=Build]").tap();
  await aimAt(0, 0);
  await touch.mouse.down();
  await touch.waitForTimeout(150);
  assert.equal(await touch.evaluate(() => lab.controls.build), true);
  await aimAt(40, 0);
  await touch.waitForTimeout(100);
  assert.equal(await touch.evaluate(() => lab.controls.build), true);
  assert.equal(await touch.evaluate(() => lab.arena.aim.size), 0);
  await aimAt(0, 0);
  await touch.mouse.up();
  await touch.locator("button[data-group=Fight]").tap();
  await touch.mouse.down();
  await aimAt(40, 0);
  await touch.waitForFunction(() => lab.arena.aim.get(1)?.x === 1);
  assert.equal(await touch.locator("#item").textContent(), "Uzi");
  await aimAt(0, -70);
  await touch.waitForFunction(() => lab.arena.aim.get(1)?.y === -1);
  await aimAt(30, 40);
  await touch.waitForFunction(() => {
    const aim = lab.arena.aim.get(1);
    return Math.abs(aim.x - 0.6) < 0.005 && Math.abs(aim.y - 0.8) < 0.005;
  });
  assert.equal(await touch.evaluate(() => lab.game.w.zombies.length), 1);
  await aimAt(-42, 0);
  await touch.waitForFunction(() => lab.game.w.wave === 6 && lab.game.w.zombies.length > 0);
  assert.equal(await touch.evaluate(() => lab.game.w.intermission), 0);
  await touch.keyboard.press("Escape");
  await view(touch, "pause");
  assert.equal(await touch.evaluate(() => lab.controls.read(lab.game.w.players[0]).fire), 0);
  assert.equal(await touch.locator("#attack b").evaluate((knob) => knob.style.transform), "");
  await touch.mouse.up();
  await touch.close();
  console.log("Touch controls, independent manual aim, no target snapping and pause reset passed");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
