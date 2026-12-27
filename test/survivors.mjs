import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { directions, frameId, rightStep } from "../src/sprite-layout.ts";
import { presets, survivorKind } from "../src/survivors.ts";

// Read back the source rectangles the actual game canvas drew. Checking the
// roster alone wouldn't catch a renderer still using the player's number.
const { coords } = JSON.parse(readFileSync("assets/actors.json"));
const frames = new Map();
for (const preset of presets)
  for (let pose = 0; pose <= rightStep; pose++)
    for (let dir = 0; dir < directions; dir++)
      for (const hit of [false, true]) {
        const [u, v, , , dx, dy] = coords[frameId(survivorKind(preset), pose, dir, hit)];
        frames.set(u + "," + v, { preset, dx, dy });
      }

async function checkSprites(page, expected) {
  const { draws, players } = await page.evaluate(async () => {
    const ctx = lab.arena.ctx;
    const draw = ctx.drawImage;
    const draws = [];
    ctx.drawImage = function (...args) {
      if (args.length === 9) draws.push([args[1], args[2], args[5], args[6]]);
      return draw.apply(this, args);
    };
    try {
      await new Promise(requestAnimationFrame);
      return { draws, players: lab.game.w.players.map(({ id, x, y, health }) => ({ id, x, y, health })) };
    } finally {
      delete ctx.drawImage;
    }
  });
  const seen = {};
  for (const [u, v, x, y] of draws) {
    const frame = frames.get(u + "," + v);
    if (!frame) continue;
    const seat = players.find((p) => Math.round(p.x) === x - frame.dx && Math.round(p.y) === y - frame.dy);
    assert.ok(seat?.health, "sprite on the wrong square");
    seen[seat.id] = frame.preset;
  }
  assert.deepEqual(seen, expected);
}

const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const browser = await chromium.launch({ args: ["--mute-audio"] });
const errors = [];
async function open(address = url, touch = false) {
  const page = await browser.newPage(
    touch ? { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true } : {},
  );
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(address);
  return page;
}
const click = (p, action) => p.click('[data-act="' + action + '"]:visible');
const choose = async (p, preset) => {
  await click(p, "survivor");
  await p.click('[data-preset="' + preset + '"]');
  assert.equal(await p.locator("#survivors").isVisible(), true);
  assert.equal(await selected(p), preset);
  await p.click("#survivors form button");
  assert.equal(await p.locator("#survivors").isVisible(), false);
  if (preset !== "auto") assert.equal(await p.innerText("#survivor"), preset);
};
const live = (p) => p.waitForFunction(() => lab.view === "game" && lab.game.w.tick > 2);
const waiting = (p) => p.waitForFunction(() => lab.view === "waiting");
const selected = (p) => p.getAttribute('#survivors [aria-pressed="true"]', "data-preset");

try {
  // A browser can refuse both reads and writes. The current tab should
  // still remember the player’s choice until it reloads, like their name.
  const privateTab = await open();
  await privateTab.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  await privateTab.reload();
  await choose(privateTab, "Bolt");
  await click(privateTab, "solo");
  await live(privateTab);
  await click(privateTab, "pause");
  await checkSprites(privateTab, { 1: "Bolt" });
  await privateTab.close();
  console.log("PASS selected survivor still works with browser storage disabled");

  const host = await open();
  await host.evaluate(() => localStorage.setItem("bh-preset", "invalid"));
  await host.reload();
  assert.equal(await host.innerText("#survivor"), "Blaze");
  await click(host, "survivor");
  assert.equal(await selected(host), "auto");
  assert.equal(await host.locator("#survivors canvas").count(), presets.length);
  await host.keyboard.press("Escape");
  assert.equal(await host.evaluate(() => document.activeElement?.id), "survivor");
  await click(host, "survivor");
  await host.fill("#survivor-name", "  Sky  Blue  ");
  await host.press("#survivor-name", "ArrowLeft");
  assert.equal(await host.evaluate(() => document.activeElement?.id), "survivor-name");
  await host.press("#survivor-name", "Enter");
  assert.equal(await host.locator("#survivors").isVisible(), false);
  assert.equal(await host.evaluate(() => lab.view), "home");
  assert.equal(await host.evaluate(() => localStorage.getItem("bh-name")), "Sky Blue");
  await host.reload();
  await click(host, "survivor");
  assert.equal(await host.inputValue("#survivor-name"), "Sky Blue");
  assert.equal(await selected(host), "auto");
  await host.fill("#survivor-name", "Taylor");
  await host.click("#survivors form button");
  await click(host, "solo");
  await live(host);
  await click(host, "pause");
  assert.equal(await host.inputValue("#player-name"), "Taylor");
  await checkSprites(host, { 1: "Blaze" });
  const before = await host.evaluate(() => lab.checksum);
  for (const preset of presets) {
    await choose(host, preset);
    await checkSprites(host, { 1: preset });
    assert.equal(await host.evaluate(() => localStorage.getItem("bh-preset")), preset);
    assert.equal(await host.evaluate(() => lab.checksum), before);
  }
  await click(host, "home");
  await click(host, "coop");
  await host.fill("#player-name", "Sky");
  await host.fill("#join-code", "ABC234");
  await click(host, "survivor");
  assert.equal(await host.inputValue("#survivor-name"), "Sky");
  await host.fill("#survivor-name", "  River  ");
  await host.click('[data-preset="Nova"]');
  assert.equal(await selected(host), "Nova");
  assert.equal(await host.locator("#survivors").isVisible(), true);
  assert.equal(await host.inputValue("#player-name"), "River");
  assert.equal(await host.inputValue("#join-code"), "ABC234");
  await host.click("#survivors .square");
  assert.equal(await host.innerText("#survivor"), "Nova");
  await host.reload();
  assert.equal(await host.innerText("#survivor"), "Nova");
  await click(host, "coop");
  assert.equal(await host.inputValue("#player-name"), "River");
  await host.press("#survivor", "Enter");
  assert.equal(await selected(host), "Nova");
  await host.keyboard.press("ArrowUp");
  await host.keyboard.press("ArrowRight");
  assert.equal(await host.evaluate(() => document.activeElement?.dataset.preset), "Bolt");
  await host.keyboard.press("Enter");
  assert.equal(await selected(host), "Bolt");
  await host.keyboard.press("ArrowLeft");
  await host.keyboard.press("ArrowDown");
  await host.keyboard.press("Space");
  assert.equal(await selected(host), "Nova");
  await host.keyboard.press("Escape");
  assert.equal(await host.evaluate(() => lab.view), "coop");
  assert.equal(await host.evaluate(() => localStorage.getItem("bh-preset")), "Nova");
  console.log("PASS all six solo sprites, unchanged simulation, keyboard, storage and invalid fallback");

  await click(host, "host");
  const invite = await host.inputValue("#invite");
  assert.equal(await host.innerText("#survivor"), "Nova");
  const guest = await open(invite, true);
  assert.equal(await guest.innerText("#survivor"), "Echo");
  await guest.tap("#survivor");
  assert.equal(await selected(guest), "auto");
  for (const [width, height] of [
    [568, 320],
    [884, 412],
    [1024, 521],
    [320, 568],
  ]) {
    await guest.setViewportSize({ width, height });
    assert.ok(
      await guest
        .locator("#survivors")
        .evaluate((d) => d.scrollWidth === d.clientWidth && d.scrollHeight === d.clientHeight),
    );
  }
  await guest.tap('[data-preset="Blaze"]');
  await host.waitForFunction(() => lab.room.names.preset(2) === "Blaze");
  assert.equal(await selected(guest), "Blaze");
  await guest.tap('[data-preset="Scout"]');
  await guest.tap('[data-preset="Scout"]');
  assert.equal(await guest.locator("#survivors").isVisible(), true);
  assert.equal(await selected(guest), "Scout");
  await host.waitForFunction(() => lab.room.names.preset(2) === "Scout");
  // The host batches the visible guest list until the next paint.
  await host.locator('#lobby-guests img[alt="Scout"]').waitFor();
  assert.equal(
    await host.locator("#lobby-guests img").getAttribute("src"),
    await guest.getAttribute("#survivor img", "src"),
  );
  assert.equal(await host.evaluate(() => lab.room.names.get(2)), "");
  await guest.tap("#survivors form button");
  assert.equal(await guest.innerText("#survivor"), "Scout");
  await click(guest, "ready");
  await host.waitForFunction(() => !lab.room.unready.size);
  await click(host, "start");
  await Promise.all([live(host), live(guest)]);
  await click(host, "pause");
  await waiting(guest);
  for (const p of [host, guest]) await checkSprites(p, { 1: "Nova", 2: "Scout" });
  await guest.tap("#survivor");
  await guest.fill("#survivor-name", "Pip");
  await guest.tap('[data-preset="Frost"]');
  await guest.tap("#survivors form button");
  assert.equal(await guest.inputValue("#player-name"), "Pip");
  await host.waitForFunction(() => lab.room.names.preset(2) === "Frost" && lab.room.names.get(2) === "Pip");
  await choose(host, "auto");
  await guest.waitForFunction(() => !lab.room.names.preset(1));
  assert.equal(await guest.evaluate(() => lab.room.names.get(1)), "River");
  await guest.tap("#survivor");
  await guest.fill("#survivor-name", "");
  await guest.tap("#survivors form button");
  await host.waitForFunction(() => lab.room.names.get(2) === "");
  assert.equal(await host.evaluate(() => lab.room.names.preset(2)), "Frost");
  const late = await open(invite);
  await choose(late, "Echo");
  await click(late, "ready");
  await waiting(late);
  for (const p of [host, guest, late]) {
    await p.waitForFunction(() => lab.game.w.players.length === 3);
    await checkSprites(p, { 1: "Blaze", 2: "Frost", 3: "Echo" });
  }
  await choose(guest, "auto");
  assert.equal(await guest.textContent("#survivor span"), "Echo");
  await click(late, "survivor");
  // A new area can confirm the current pause again just after a late join.
  // Refreshing the same menu must not dismiss a choice in progress.
  await late.fill("#survivor-name", "Willow");
  await late.evaluate(() => lab.room.cb.regions.pause(true));
  assert.equal(await late.locator("#survivors").isVisible(), true);
  assert.equal(await late.inputValue("#survivor-name"), "Willow");
  await late.click('[data-preset="auto"]');
  await late.click("#survivors form button");
  await host.waitForFunction(() => lab.room.names.get(3) === "Willow");
  await host.waitForFunction(() => !lab.room.names.preset(2) && !lab.room.names.preset(3));
  await checkSprites(host, { 1: "Blaze", 2: "Echo", 3: "Bolt" });
  await click(late, "survivor");
  await click(host, "resume");
  await live(late);
  assert.equal(await late.locator("#survivors").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("PASS touch, anonymous guest, pause changes, late join and automatic seats on three cameras");
} finally {
  await browser.close();
  server.close();
}
