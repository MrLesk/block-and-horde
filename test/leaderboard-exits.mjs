// Exercise actual page exits, including the browser's last chance to send
// a request. Only use a temporary Worker and its isolated leaderboard.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, webkit } from "playwright";
import { bundle } from "../scripts/build.mjs";
import { localSignalWorker } from "./signal-worker.mjs";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use only local signaling");
const { worker } = await localSignalWorker(false, await bundle({ hosted: true }));
const origin = (await worker.ready).origin;
const db = await worker.getD1Database("SCORES");
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {});
const errors = [];
async function open(url = origin, phone = false) {
  // Leave the context open after closing its tab, as in a real browser.
  const context = await browser.newContext(
    phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {},
  );
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.url().includes("/api/") && !r.ok()) errors.push(r.url() + " " + r.status());
  });
  await page.goto(url);
  return page;
}
const click = (p, key) =>
  p
    .locator('[data-act="' + key + '"]:visible')
    .first()
    .click();
const name = async (p, label) => {
  await p.fill("#player-name", label);
  await p.press("#player-name", "Enter");
};
async function fight(p) {
  // The HUD shows a predicted count before the first tick. Only the
  // announcement confirms that wave one started and this run can score.
  await p.locator("#notice span", { hasText: "Wave 1" }).waitFor();
  await click(p, "pause");
  await p.locator('[data-act="resume"]').waitFor();
}
async function host(label) {
  const page = await open();
  await click(page, "coop");
  await page.fill("#player-name", label);
  await click(page, "host");
  await page.locator("#invite").waitFor();
  return page;
}
const rows = async () =>
  (await db.prepare("SELECT host,players,roster,wave FROM games ORDER BY id").all()).results;
const names = async () => (await rows()).map((r) => r.host).sort();
async function saved(label, timeout = 3000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if ((await names()).includes(label)) return;
    await delay(100);
  }
  assert.fail(label + " was not saved. Found " + JSON.stringify(await rows()) + " " + errors);
}
try {
  // A fast reload can reach a different edge before a slow beacon.
  const post = (path, body) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const { ticket } = await (await post("/api/run")).json();
  const resume = { ticket, attempt: 2 };
  const score = { wave: 1, kills: 4, ticks: 50, roster: [[1, "Late"]] };
  for (const data of [resume, { ...resume, score }, { ticket, attempt: 1, score }])
    assert.equal((await post("/api/exit", data)).status, 204);

  const solo = await open(origin, true);
  await click(solo, "solo");
  await fight(solo);
  await name(solo, "Restart");
  await solo.reload();
  await solo.locator('[data-act="resume"]').waitFor();
  // Cancel a navigation before pagehide. Backgrounding also stays in the match.
  const departures = [];
  solo.on("request", (r) => {
    if (r.url().endsWith("/api/exit")) departures.push(r.resourceType());
  });
  await solo.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert.deepEqual(departures, []);
  const resumed = solo.waitForResponse(
    (r) => r.url().endsWith("/api/exit") && r.request().resourceType() === "fetch",
  );
  await solo.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
  assert.equal((await resumed).status(), 204);
  await click(solo, "restart");
  await fight(solo);
  assert.deepEqual(await rows(), []);
  await name(solo, "Menu");
  await click(solo, "survivor");
  await solo.tap('[data-preset="Nova"]');
  await solo.tap("#survivors form button");
  await click(solo, "home");
  await click(solo, "leaderboard");
  await solo.locator("#scores tbody tr").waitFor();
  assert.equal(await solo.locator("#scores bdi").textContent(), "Menu");
  assert.deepEqual(await names(), ["Menu"]);
  assert.deepEqual(JSON.parse((await rows())[0].roster), [[1, "Menu"]]);
  console.log("Back to menu submitted the solo run before the first leaderboard read");

  const closed = await open();
  await click(closed, "solo");
  await fight(closed);
  await name(closed, "Tab");
  await closed.reload();
  await closed.locator('[data-act="resume"]').waitFor();
  await name(closed, "Closed");
  await closed.close({ runBeforeUnload: true });
  const fallback = await open();
  await fallback.addInitScript(() => {
    // A browser may skip beforeunload and still fire pagehide.
    window.addEventListener("beforeunload", (e) => e.stopImmediatePropagation());
    navigator.sendBeacon = () => false;
  });
  await fallback.reload();
  await click(fallback, "solo");
  await fight(fallback);
  await name(fallback, "Fallback");
  await fallback.goto(origin + "/?left");
  assert.deepEqual(await names(), ["Menu"], "page exits must wait for possible reloads");

  const room = await host("Room");
  await click(room, "start");
  await fight(room);
  await room.reload();
  await room.locator('[data-act="resume"]').waitFor();
  await name(room, "Lone host");
  await room.close({ runBeforeUnload: true });

  const first = await host("Original");
  const guest = await open(await first.locator("#invite").inputValue(), true);
  await guest.click("[data-act=ready]");
  await name(guest, "Second");
  await first.waitForFunction(() => document.querySelector("#players")?.textContent === "2 players ready");
  await click(first, "start");
  await fight(first);
  await guest.locator('[data-act="friendly"]:disabled').waitFor();
  await click(first, "home");
  await guest.locator('[data-act="friendly"]:enabled').waitFor();
  assert.ok(!(await names()).includes("Original"), "choosing a new host cannot end the run");
  await click(guest, "home");
  await click(guest, "leaderboard");
  await guest.locator("#scores tbody tr").filter({ hasText: "Second" }).waitFor();
  await saved("Second");
  const last = (await rows()).find((r) => r.host === "Second");
  assert.deepEqual(JSON.parse(last.roster), [[2, "Second"]]);
  console.log("The host left an active game and only the last teammate's exit saved it");

  const staying = await host("Staying");
  const other = await open(await staying.locator("#invite").inputValue());
  await other.click("[data-act=ready]");
  await staying.waitForFunction(() => document.querySelector("#players")?.textContent === "2 players ready");
  await click(staying, "start");
  await fight(staying);
  await other.locator('[data-act="friendly"]:disabled').waitFor();
  await click(other, "home");
  await staying.waitForFunction(() => !document.querySelector("#teammates .mate"));
  assert.ok(!(await names()).includes("Staying"), "a guest leaving must keep the match open");
  await click(staying, "home");
  await saved("Staying");
  await saved("Lone host", 14000);
  await saved("Closed", 18000);
  await saved("Fallback", 5000);
  assert.deepEqual(await names(), ["Closed", "Fallback", "Lone host", "Menu", "Second", "Staying"]);
  assert.ok((await rows()).every((r) => r.wave === 1 && r.players === 1));
  assert.deepEqual(errors, []);
  console.log("Closed tabs, refused beacon, reload and immediate wave one restart passed", engine.name());
} finally {
  await browser.close();
  await worker.dispose();
}
