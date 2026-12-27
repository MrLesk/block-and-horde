import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { tileAt } from "./build-rows.mjs";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { Game, COLS, CX, CY, S, GRENADE, CRATE_TICKS, RAPID_TICKS, FORTIFIED, equipment } from "../src/game.ts";

const server = await serve({ port: 0, test: true });
const url = "http://127.0.0.1:" + server.address().port + "/";
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {});
const errors = [];
async function open(touch, address = url) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    isMobile: touch,
    hasTouch: touch,
  });
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(address);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const click = (p, action) =>
  p
    .locator('[data-act="' + action + '"]:visible')
    .first()
    .click();
const world = (p) => p.evaluate(() => lab.game.w);
// The private camera no longer contains another player's bonus timer.
// A late arrival in this small room keeps a separate recovery copy.
const ready = (p, count = 2) =>
  p.waitForFunction(
    (n) =>
      lab.view === "waiting" &&
      lab.room.regions.runtime?.totals?.count === n &&
      lab.room.regions.runtime?.stats.replicated > 0,
    count,
  );
async function saved(p, n) {
  return p.evaluate(async (n) => {
    const until = performance.now() + 10000;
    while (performance.now() < until) {
      const s = lab.room?.regions,
        g = s?.runtime;
      if (s?.paused && g?.settled && g.totals?.count === n) {
        const world = (await g.audit()).copies.find((c) => c.area === 0)?.data.w;
        if (world?.players.length === n && s.runtime === g) return world;
      }
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    throw Error("No settled recovery copy");
  }, n);
}
const hint = (p, text) =>
  p.waitForFunction((s) => document.querySelector("#hint").innerText.includes(s), text);
async function dragRight(p, selector) {
  const b = await p.locator(selector).boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2);
}

// Leave space for the whole refill, with the route to the drop still open.
async function spendWalls(page, touch) {
  if (touch) await pickTool(page, FORTIFIED);
  else {
    await page.keyboard.press("b");
    await page.keyboard.press("2");
  }
  const wall = equipment[FORTIFIED];
  let left = wall.capacity;
  for (const x of [-1, 0, 1]) {
    const tile = await tileAt(page, x, -2);
    if (touch) await page.touchscreen.tap(tile.x, tile.y);
    else await page.mouse.click(tile.x, tile.y);
    left--;
    await page.waitForFunction((n) => document.querySelector("#amount").textContent === n + " left", left);
  }
  return left + wall.refill;
}

// Keep the first kill and the path to its crate independent of the spawn pattern.
function firstDrop(wave, dx, dy) {
  const game = new Game([1], 15);
  const w = game.w;
  Object.assign(w, { wave, spawning: 2, countdown: 9999 });
  game.spawnAt(CX + dx + (CY + dy) * COLS, w.nextId++, w.spawned++, 0);
  w.zombies[0].delay = 500;
  return w;
}

try {
  // The target is east of the phone camera. Wave 8 still has no turrets.
  const phone = await open(true);
  await phone.evaluate((w) => lab.launch(w), firstDrop(8, 16, 0));
  const expected = await spendWalls(phone, true);
  await pickTool(phone, 1);
  await dragRight(phone, "#attack");
  await phone.waitForFunction(() => lab.game.w.crates.length === 1);
  await phone.mouse.up();
  await hint(phone, "gold crates");
  assert.match(await phone.textContent("#hint"), /defenses/);
  assert.match(await phone.textContent("#hint"), /armor/);
  assert.equal(await phone.locator("#armor").isVisible(), false);
  assert.ok(
    await phone.evaluate(() => {
      const { arena, game } = lab;
      return game.w.crates[0].x > arena.x + arena.canvas.width;
    }),
    "the pickup should be outside the narrow viewport",
  );
  // Look for the gold arrow to the right of the player in the actual canvas.
  await phone.waitForFunction(() => {
    const { arena, game } = lab;
    const p = game.w.players[0];
    const pixels = arena.ctx.getImageData(p.x - arena.x + 52, p.y - arena.y - 8, 24, 16).data;
    let gold = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] === 255 && pixels[i + 1] === 207 && pixels[i + 2] === 61) gold++;
    return gold > 12;
  });
  const before = (await world(phone)).players[0].ammo;
  await dragRight(phone, "#stick");
  await phone.waitForFunction(() => lab.game.w.players[0].rapid > 0);
  await phone.mouse.up();
  await hint(phone, "Rapid fire");
  assert.match(await phone.textContent("#hint"), /2 crates/);
  assert.equal(await phone.getByRole("meter", { name: "Armor" }).getAttribute("aria-valuenow"), "10");
  assert.equal(await phone.textContent("#armor-points"), "10/10");
  assert.equal((await world(phone)).crates.length, 0);
  assert.ok(before + 32 > 60);
  assert.equal((await world(phone)).players[0].ammo, 60);
  assert.equal((await world(phone)).players[0].turrets, 0);
  assert.equal(await phone.locator("#amount").textContent(), "60 / 60");
  assert.ok(await phone.evaluate(() => lab.arena.labels.some((label) => label.msg.includes("+Defenses"))));
  await pickTool(phone, FORTIFIED);
  assert.equal(await phone.textContent("#amount"), expected + " left");
  assert.equal((await world(phone)).intermission, 0, "the crate refills walls before the wave ends");
  await click(phone, "pause");
  const toggle = (p) => p.locator('[data-act="friendly"]');
  assert.equal(await toggle(phone).getAttribute("aria-checked"), "false");
  await toggle(phone).tap();
  assert.equal((await world(phone)).friendlyFire, true);
  await click(phone, "resume");
  await phone.locator("#friendly-badge").waitFor();
  await click(phone, "pause");
  await click(phone, "restart");
  assert.equal((await world(phone)).friendlyFire, false);
  assert.equal(await phone.locator("#armor").isVisible(), false);
  assert.equal((await world(phone)).players[0].armor, undefined);
  await phone.close();
  console.log("Phone aim, crate marker, movement, ammo, mid-wave fortified walls and rapid fire passed");

  // Walk the east road through all three upgrades. A point-blank
  // grenade with friendly fire on takes exactly the final 30 points.
  const runner = await open(false);
  const trail = new Game([1], 27).w;
  Object.assign(trail, { wave: 1, spawning: 1, countdown: 9999, friendlyFire: true });
  const startAt = trail.players[0];
  startAt.inv = 0;
  for (let i = 0; i < 6; i++)
    trail.crates.push({ x: startAt.x + (2 + 4 * i) * S, y: startAt.y, end: CRATE_TICKS });
  await runner.evaluate((w) => lab.launch(w), trail);
  const meter = runner.getByRole("meter", { name: "Armor" });
  await runner.keyboard.down("KeyD");
  for (const n of [10, 20, 30])
    await runner.waitForFunction((n) => document.querySelector("#armor-points").textContent === n + "/" + n, n);
  await runner.keyboard.up("KeyD");
  assert.equal(await meter.getAttribute("aria-valuemax"), "30");
  assert.equal(await runner.locator("#armor-plates span:not(.locked)").count(), 3);
  assert.doesNotMatch(await runner.textContent("#hint"), /crate/i);
  await runner.evaluate((kind) => {
    const { tick, grenades, players } = lab.game.w;
    const { id, x, y } = players[0];
    grenades.push({ kind, who: id, x, y, tx: x, ty: y, end: tick + 1 });
  }, GRENADE);
  await runner.waitForFunction(() => document.querySelector("#armor-points").textContent === "0/30");
  assert.equal(await meter.getAttribute("aria-valuenow"), "0");
  assert.equal(await runner.textContent("#hp"), "100");
  assert.ok(await runner.evaluate(() => lab.arena.labels.some((a) => a.msg === "Armor broken!")));
  await runner.evaluate(({ step, life }) => {
    const { players, crates, tick } = lab.game.w;
    const { x, y } = players[0];
    crates.push({ x: x + step, y, end: tick + life });
  }, { step: 2 * S, life: CRATE_TICKS });
  await runner.keyboard.down("KeyD");
  await runner.waitForFunction(() => document.querySelector("#armor-points").textContent === "30/30");
  await runner.keyboard.up("KeyD");
  assert.ok(await runner.evaluate(() => lab.arena.labels.some((a) => a.msg === "Armor repaired")));
  await runner.close();
  console.log("Desktop armor upgrades, absorption, break and full repair passed");

  const host = await open(false);
  await click(host, "coop");
  await click(host, "host");
  const invite = await host.locator("#invite").inputValue();
  // On wave 9, leave an unclaimed drop south of the second player's spawn.
  await host.evaluate((w) => lab.launch(w), firstDrop(9, -3, 5));
  await host.waitForFunction(() => lab.view === "game" && lab.room.regions.runtime?.primary);
  await host.keyboard.down("Space");
  await host.waitForFunction(() => lab.game.w.crates.length === 1);
  await host.keyboard.up("Space");
  await hint(host, "gold crates");
  const start = await world(host);
  await host.waitForFunction(() => lab.game.w.kills >= 1);
  assert.equal((await world(host)).kills, 1);
  assert.ok(start.crates[0].end - start.tick <= CRATE_TICKS);
  await click(host, "pause");
  const guest = await open(false, invite);
  await guest.click("[data-act=ready]");
  await ready(guest);
  assert.deepEqual(
    (await world(guest)).crates,
    (await world(host)).crates,
    "late join must see the unclaimed crate",
  );
  assert.deepEqual(await saved(guest, 2), await saved(host, 2));
  await click(host, "resume");
  await guest.waitForFunction(() => lab.view === "game");
  const guestWalls = await spendWalls(guest, false);
  await guest.keyboard.press("b");
  await guest.keyboard.press("2");
  await guest.keyboard.down("Space");
  // Move to the column of the drop first. Wait for the authoritative
  // position so a slow browser can take an extra tick to turn.
  await guest.keyboard.down("KeyA");
  await guest.waitForFunction(() => lab.game.w.players[0].x <= lab.game.w.crates[0].x + 6);
  await guest.keyboard.up("KeyA");
  await guest.keyboard.down("KeyS");
  await guest.waitForFunction(() => lab.game.w.players.find((p) => p.id === lab.room.id)?.rapid > 0);
  await guest.keyboard.up("KeyS");
  await guest.keyboard.up("Space");
  await hint(guest, "Rapid fire");
  assert.equal(await guest.textContent("#armor-points"), "10/10");
  assert.equal(await guest.locator("#armor-plates span:not(.locked)").count(), 1);
  assert.equal(await host.locator("#armor").isVisible(), false);
  await click(host, "pause");
  await ready(guest);
  const collected = await saved(host, 2);
  assert.ok(
    !collected.crates.some(
      (c) => c.x === start.crates[0].x && c.y === start.crates[0].y && c.end === start.crates[0].end,
    ),
    "the contested crate was consumed",
  );
  assert.equal(collected.packs, 1);
  assert.deepEqual(
    collected.players.map((p) => p.looted),
    [0, 1],
  );
  for (const p of [guest, host]) {
    await p.waitForFunction(() =>
      [...document.querySelectorAll("#match-board tbody tr")].some((row) => row.cells[4].textContent === "1"),
    );
    const crates = p.locator('#match-board [data-sort="3"]');
    await crates.click();
    assert.equal(await p.locator("#match-board tr:first-child td:last-child").textContent(), "1");
    assert.equal(
      await p.locator("#match-board tbody tr:first-child").evaluate((row) => row.classList.contains("mine")),
      p === guest,
    );
    await crates.click();
    assert.equal(await p.locator("#match-board tr:first-child td:last-child").textContent(), "0");
  }
  assert.equal(
    collected.players.find((p) => p.id === 1).ammo,
    60,
    "team ammo cannot exceed the limit",
  );
  const collector = collected.players.find((p) => p.id === 2);
  assert.equal(collector.armor, 10);
  assert.equal(collected.players[0].armor, undefined);
  const boost = collector.rapid;
  assert.ok(boost > 0 && boost <= RAPID_TICKS);
  assert.equal(collector.fortified, guestWalls);
  assert.deepEqual(collected.players.map((p) => p.turrets), [0, 1]);
  assert.equal(collector.grenades, 6, "grenade pouch is full");
  assert.ok(!collected.players[0].rapid);
  assert.deepEqual(await saved(guest, 2), collected);
  assert.equal((await world(guest)).players.find((p) => p.id === 2).rapid, boost);
  assert.ok(await toggle(guest).isDisabled());
  await click(host, "friendly");
  await guest.waitForFunction(() => lab.game.w.friendlyFire);
  assert.equal(await toggle(guest).getAttribute("aria-checked"), "true");
  const later = await open(true, invite);
  await later.click("[data-act=ready]");
  await ready(later, 3);
  assert.equal(await toggle(later).getAttribute("aria-checked"), "true");
  assert.deepEqual(await saved(later, 3), await saved(host, 3), "new backup must keep the active boost");
  for (const p of [host, guest, later]) {
    await p.waitForFunction(
      () =>
        document.querySelectorAll("#match-board tbody tr").length === 3 &&
        !document.querySelector("#match-board tbody").textContent.includes("–"),
    );
  }
  assert.deepEqual(
    await later
      .locator("#match-board .mine")
      .evaluate((tr) => [...tr.cells].slice(2).map((c) => c.textContent)),
    ["0", "0", "0"],
  );
  const afterJoin = await saved(later, 3);
  assert.equal(afterJoin.players.find((p) => p.id === 2).rapid, boost);
  assert.equal(afterJoin.players.find((p) => p.id === 3).armor, undefined);
  assert.equal((await world(later)).players.find((p) => p.id === 2)?.armor, 10);
  assert.equal(afterJoin.players.find((p) => p.id === 3).ammo, 60, "joining does not replay old bonuses");
  assert.deepEqual(afterJoin.players.map((p) => p.turrets), [0, 1, 0]);
  assert.equal((await world(later)).players.find((p) => p.id === 2)?.rapid, undefined);
  // The original coordinator leaves while the collector still has the boost.
  await host.close();
  for (const p of [guest, later])
    await p.waitForFunction(() => lab.game.w.players.length === 2 && ["waiting", "pause"].includes(lab.view));
  const [leader, other] = (await guest.evaluate(() => lab.room.host)) ? [guest, later] : [later, guest];
  await leader.waitForFunction(() => lab.view === "pause");
  assert.deepEqual(await saved(guest, 2), await saved(later, 2));
  const recovered = (await world(guest)).players.find((p) => p.id === 2);
  assert.equal(recovered.rapid, boost);
  assert.equal(recovered.grenades, 6, "limit survives takeover");
  assert.equal(recovered.armor, 10, "armor survives the original host leaving");
  assert.equal(recovered.fortified, guestWalls, "one refill after takeover");
  assert.equal(recovered.turrets, 1, "the only turret stays with the collector after takeover");
  assert.equal(await toggle(leader).getAttribute("aria-checked"), "true");
  assert.ok(await toggle(leader).isEnabled());
  await click(leader, "friendly");
  await other.waitForFunction(() => !lab.game.w.friendlyFire);
  assert.equal(await toggle(other).getAttribute("aria-checked"), "false");
  await click(leader, "resume");
  await guest.waitForFunction(() => lab.view === "game");
  await guest.keyboard.down("Space");
  await guest.waitForFunction(() => lab.game.w.players.find((p) => p.id === 2).rapid === 0);
  await guest.keyboard.up("Space");
  assert.equal(await guest.locator("#armor").isVisible(), true, "armor outlasts rapid fire");
  await click(leader, "pause");
  await ready(other);
  assert.deepEqual(await saved(other, 2), await saved(leader, 2));
  assert.deepEqual(errors, []);
  console.log(
    "Guest pickup, third player joining during rapid fire, coordinator exit and boost expiry passed",
  );
} finally {
  await browser.close();
  server.close();
}
