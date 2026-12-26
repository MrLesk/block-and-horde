import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import {
  equipment,
  toolbar,
  PLANKS_PER_PLAYER,
  SPIKES,
  FORTIFIED,
  SNIPER,
  FLAMETHROWER,
} from "../src/game.ts";
import { tileAt } from "./build-rows.mjs";

const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const browser = await engine.launch();
const errors = [];
const frames = (page, n = 3) =>
  page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
const player = (p) => p.evaluate(() => lab.game.w.players[0]);
const selected = async (p, name) => {
  await p.waitForFunction((expected) => document.querySelector("#item").textContent === expected, name);
  assert.equal(await p.locator(".tool[aria-pressed=true]").getAttribute("aria-label"), name);
};
const center = async (p, selector, id = 1) => {
  const box = await p.locator(selector).boundingBox();
  assert.ok(box, selector + " must be visible");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), id };
};
async function open({ touch = false, controller = false, classic = false } = {}) {
  const page = await browser.newPage({
    viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
    hasTouch: touch,
    isMobile: touch,
  });
  page.setDefaultTimeout(4000);
  page.on("pageerror", (e) => errors.push(e.message));
  if (controller)
    await page.addInitScript(() => {
      window.pad = {
        connected: true,
        index: 0,
        mapping: "standard",
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      Object.defineProperty(navigator, "getGamepads", { value: () => (window.pad ? [window.pad] : []) });
    });
  await page.goto(url + (classic ? "?controls=classic" : ""));
  await page.evaluate(() => document.fonts.ready);
  if (!controller) {
    await page.locator("[data-act=solo]").first()[touch ? "tap" : "click"]();
    await page.locator("#arena").waitFor();
    assert.equal((await player(page)).health, 100);
  }
  return page;
}
// Test the real opening first. Set up a later wave to exercise every unlock
// with normal input and no enemies between the player and the target tile.
async function lateWave(p) {
  await p.evaluate(() => {
    lab.launch();
    Object.assign(lab.game.w, { wave: 8, intermission: 0, spawning: 1, countdown: 99999 });
  });
  await p.waitForFunction(() => lab.controls.cleared === 7);
  assert.equal((await player(p)).wood, PLANKS_PER_PLAYER);
  assert.equal(await p.locator(".tool.locked").count(), 0);
}
async function desktop() {
  const classic = await open({ classic: true });
  await classic.keyboard.press("7");
  assert.equal(await classic.locator("#item").textContent(), "Barricade");
  assert.equal(await classic.locator("#action-head").count(), 0);
  await classic.close();

  const p = await open();
  const press = (k) => p.keyboard.press(k);
  await press("7");
  await selected(p, "Pistol");
  assert.match(await p.locator("#hint").textContent(), /after wave 6/);
  await press("8");
  await selected(p, "Pistol");
  await press("BracketLeft");
  await selected(p, "Grenade");
  await press("b");
  await press("3");
  await selected(p, "Barricade");
  assert.match(await p.locator("#hint").textContent(), /after wave 2/);
  await press("Escape");
  await selected(p, "Pistol");
  await lateWave(p);
  for (const [i, id] of toolbar.slice(0, 8).entries()) {
    await press(String(i + 1));
    await selected(p, equipment[id].name);
  }
  await press("q");
  await selected(p, "Flamethrower");
  await press("q");
  await selected(p, "Sniper");
  await press("BracketRight");
  await selected(p, "Pistol");
  await p.mouse.wheel(0, -110);
  await selected(p, "Sniper");
  await press("Control+7");
  await selected(p, "Sniper");
  await press("b");
  await press("Numpad3");
  await selected(p, "Spike wall");
  const spot = await tileAt(p, 3, 2);
  await p.mouse.click(spot.x, spot.y);
  await p.waitForFunction((kind) => lab.game.w.walls.at(-1).kind === kind, SPIKES);
  const wood = PLANKS_PER_PLAYER - equipment[SPIKES].cost;
  assert.equal((await player(p)).wood, wood);
  await press("m");
  await press("2");
  await selected(p, "Danger");
  await p.mouse.click(spot.x + 30, spot.y);
  await selected(p, "Spike wall");
  assert.equal(await p.locator(".marker").count(), 1);
  assert.equal((await player(p)).wood, wood);
  await press("5");
  await press("m");
  await press("Escape");
  await selected(p, "Salvage");
  await p.mouse.click(spot.x, spot.y);
  await p.waitForFunction((n) => lab.game.w.players[0].wood === n, wood + equipment[SPIKES].salvage);
  await press("b");
  await selected(p, "Sniper");
  await p.mouse.click(spot.x, spot.y, { button: "right" });
  await p.waitForFunction((kind) => lab.game.w.walls.at(-1).kind === kind, SPIKES);
  await selected(p, "Sniper");
  await p.keyboard.down("q");
  await p.locator("#tool-wheel").waitFor();
  const point = await center(p, '.tool[data-tool="' + FLAMETHROWER + '"]');
  await p.mouse.move(point.x, point.y);
  await p.keyboard.up("q");
  await selected(p, "Flamethrower");
  await p.mouse.down();
  await p.waitForFunction(() => lab.game.w.players[0].fuel < 90);
  await press("b");
  await p.mouse.up();
  const after = await player(p);
  await frames(p, 9);
  assert.equal((await player(p)).fuel, after.fuel);
  await press("Escape");
  await press("Escape");
  await p.locator("[data-act=resume]").first().click();
  await selected(p, "Flamethrower");
  await p.evaluate(() => (lab.game.w.players[0].fuel = 0));
  await selected(p, "Minigun");
  await press("r");
  await selected(p, "Sniper");
  await p.close();
  console.log(
    "Classic keys, all eight Fight slots, locks, row cycling, swap, placement, salvage, Map, cancel, wheel and fallback passed",
  );
}

async function mobile() {
  const p = await open({ touch: true });
  const tap = async (sel) => {
    await p.locator(sel).tap();
    await frames(p);
  };
  const pick = async (id) => {
    await tap("#picker");
    await tap('.tool[data-tool="' + id + '"]');
  };
  await tap("#picker");
  await tap('.tool[data-tool="' + SNIPER + '"]');
  await selected(p, "Pistol");
  assert.match(await p.locator("#hint").textContent(), /after wave 7/);
  await lateWave(p);
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width, height });
    await frames(p);
    await tap("#picker");
    const usable = await p.locator("#tool-wheel .tool").evaluateAll(
      (buttons) =>
        buttons.filter((b) => {
          const r = b.getBoundingClientRect();
          return (
            r.width >= 44 &&
            r.height >= 44 &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          );
        }).length,
    );
    assert.equal(usable, 8, "wheel targets at " + width + " × " + height);
    await tap('.tool[data-tool="' + FLAMETHROWER + '"]');
    await selected(p, "Flamethrower");
    assert.equal(
      await p.locator("#item").evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
      true,
      "item name fits at " + width,
    );
    await pick(SNIPER);
    await selected(p, "Sniper");
    await tap("button[data-group=Fight]");
    await selected(p, "Flamethrower");
  }
  await tap("button[data-group=Build]");
  await pick(SPIKES);
  await selected(p, "Spike wall");
  const { x, y } = await tileAt(p, 2, 2);
  await p.touchscreen.tap(x, y);
  await p.waitForFunction((kind) => lab.game.w.walls.at(-1).kind === kind, SPIKES);
  const before = await player(p);
  await tap("button[data-group=Map]");
  await pick("Defend");
  await p.touchscreen.tap(x + 40, y + 20);
  await selected(p, "Spike wall");
  assert.equal(await p.locator(".marker").count(), 1);
  if (engine === chromium) {
    const session = await p.context().newCDPSession(p);
    const touch = async (type, ...touchPoints) => {
      await session.send("Input.dispatchTouchEvent", { type: "touch" + type, touchPoints });
      await frames(p);
    };
    await touch("Start", { x: x + 52, y, id: 1 });
    await touch("Cancel");
    assert.equal((await player(p)).wood, before.wood);
    const move = await center(p, "#stick"),
      aim = await center(p, "#attack", 2);
    const left = { ...move, x: move.x - 32 };
    await touch("Start", move);
    await touch("Move", left);
    await touch("Start", left, aim);
    await touch("Move", left, { ...aim, x: aim.x + 34 });
    await p.waitForFunction(() => lab.game.w.players[0].fuel < 90);
    await touch("End");
    await selected(p, "Flamethrower");
    const both = await player(p);
    assert.ok(both.x < before.x);
    assert.equal(both.wood, before.wood);
    await lateWave(p);
    const button = await center(p, "#picker", 2);
    const start = await player(p);
    await touch("Start", move);
    await touch("Move", left);
    await touch("Start", left, button);
    await touch("Move", left, { ...button, x: button.x - 28, y: button.y - 28 });
    await touch("End", left);
    await touch("End");
    await selected(p, "Sniper");
    assert.ok((await player(p)).x < start.x);
    await touch("Start", button);
    await touch("Move", { ...button, x: button.x + 33 });
    await touch("Cancel");
    await selected(p, "Sniper");
    assert.equal(await p.locator("#tool-wheel").isVisible(), false);
  }
  await p.close();
  console.log("Touch wheel, five layouts, locked slots, active Fight swap, traps and one-shot Map passed");
}

async function gamepad() {
  const p = await open({ controller: true });
  const input = async (buttons = [], axes = [0, 0, 0, 0]) => {
    await p.evaluate(
      ({ buttons, axes }) => {
        window.pad.buttons.forEach((b, i) => {
          b.pressed = buttons.includes(i);
          b.value = Number(b.pressed);
        });
        window.pad.axes = axes;
      },
      { buttons, axes },
    );
    await frames(p);
  };
  const tap = async (i) => {
    await input([i]);
    await input();
  };
  await tap(0);
  await p.locator("#arena").waitFor();
  await selected(p, "Pistol");
  await lateWave(p);
  await tap(4);
  await selected(p, "Sniper");
  await tap(5);
  await selected(p, "Pistol");
  await input([5], [0, 0, -0.8, -0.8]);
  await p.locator("#tool-wheel").waitFor();
  await input();
  await selected(p, "Sniper");
  await tap(2);
  await selected(p, "Pistol");
  await tap(2);
  await selected(p, "Sniper");
  await input([6]);
  await selected(p, "Barricade");
  await input([6, 5]);
  await input([6]);
  await selected(p, "Fortified wall");
  await input([6, 7]);
  await p.waitForFunction((kind) => lab.game.w.walls.at(-1).kind === kind, FORTIFIED);
  await input([7]);
  await selected(p, "Sniper");
  assert.equal((await player(p)).rounds, 12, "releasing Build must not fire");
  await input();
  await tap(3);
  await tap(5);
  await selected(p, "Danger");
  await input([7]);
  await selected(p, "Sniper");
  await frames(p, 6);
  assert.equal(await p.locator(".marker").count(), 1);
  assert.equal((await player(p)).rounds, 12, "placing a marker must not fire");
  await input();
  await input([7], [0, 0, 1, 0]);
  await input();
  assert.equal((await player(p)).rounds, 11);
  const x = (await player(p)).x;
  await input([5], [-1, 0, 0, 1]);
  await p.locator("#tool-wheel").waitFor();
  await input([5, 1]);
  await input();
  await selected(p, "Sniper");
  assert.equal(await p.locator("#tool-wheel").isVisible(), false);
  assert.ok((await player(p)).x < x);
  await tap(9);
  await p.locator("[data-act=resume]").first().waitFor();
  await tap(9);
  await input([6]);
  await p.evaluate(() => (window.pad = null));
  await frames(p);
  assert.equal(await p.getAttribute("#hud", "data-input"), "keys");
  await selected(p, "Sniper");
  await p.close();
  console.log(
    "Simulated standard gamepad start, swap, cycle, wheel, trigger safety, movement, cancel, pause and disconnect passed",
  );
}
try {
  await desktop();
  await mobile();
  await gamepad();
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
  server.close();
}
