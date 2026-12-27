// Exercise the real menus, production bundle, RTC links and coordinator
// workers. No lab globals or manufactured assignments.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { BARRICADE, equipment } from "../src/game.ts";
import { bundle } from "../scripts/build.mjs";
import { serve } from "../scripts/serve.mjs";
import { localSignalWorker } from "./signal-worker.mjs";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use the local room service");
const kit = process.env.BROWSER === "webkit";
const cloud = process.argv.includes("--worker");
const service = cloud && (await localSignalWorker(false, await bundle({ hosted: true })));
const server = !cloud && (await serve({ port: 0 }));
const origin = cloud ? (await service.worker.ready).origin : "http://127.0.0.1:" + server.address().port;
const browser = await (kit ? webkit.launch({ executablePath: process.env.WEBKIT_PATH }) : chromium.launch());
const errors = [],
  sockets = new Map(),
  pages = [];
const click = (p, action) => p.locator('[data-act="' + action + '"]:visible').click();
const pass = (p, id) => p.locator('[data-pass="' + id + '"]').click();
const drop = (p, id) => p.locator('[data-drop="' + id + '"]').click();
const tick = (p) => p.locator("#debug-tick").evaluate((el) => Number(el.textContent.split(" ")[1]));
const advance = (p, t) =>
  p.waitForFunction((t) => Number(document.querySelector("#debug-tick")?.textContent.split(" ")[1]) > t, t);
async function client(url, mobile = false) {
  const page = await browser.newPage(
    mobile
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1340, height: 840 } },
  );
  pages.push(page);
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  // Playwright may stop forwarding socket events when a tab is destroyed.
  page.on("close", () => {
    for (const [ws, tab] of sockets) if (tab === page) sockets.delete(ws);
  });
  page.on("websocket", (ws) => {
    sockets.set(ws, page);
    ws.on("close", () => sockets.delete(ws));
    assert.equal(new URL(ws.url()).host, new URL(origin).host);
    for (const event of ["framesent", "framereceived"])
      ws.on(event, ({ payload }) => {
        if (typeof payload !== "string" || JSON.parse(payload).type === "packet")
          errors.push("Game data over signaling");
      });
  });
  await page.addInitScript(() => {
    const Peer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Peer {
      constructor(options) {
        super({ ...options, iceServers: [] });
      }
    };
  });
  await page.goto(origin + url);
  assert.equal(await page.evaluate(() => "lab" in window), false);
  return page;
}

async function live(page, owner, players, areas, manage = true) {
  await page.waitForFunction(
    ([owner, players, areas, manage]) => {
      const host = document.querySelector("#debug-host")?.textContent;
      return (
        document.documentElement.classList.contains("debug-open") &&
        host === "Host P" + owner + " · " + areas + (areas === 1 ? " area" : " areas") &&
        document.querySelectorAll("#debug-players [data-player]").length === players &&
        (manage
          ? !!document.querySelector("[data-pass]:enabled:not([hidden])")
          : !document.querySelector("[data-pass]:not([hidden])"))
      );
    },
    [owner, players, areas, manage],
    { timeout: 30000 },
  );
}

async function countSockets(n) {
  for (let i = 0; sockets.size !== n && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(sockets.size, n, "Guests detach again after recovery");
}
async function inspect(page, owner, players, areas) {
  await page.click("#pause");
  await click(page, "placement");
  await page.locator("#area-map .regions").waitFor();
  const [file] = await Promise.all([page.waitForEvent("download"), click(page, "report")]);
  const report = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(report.owner, owner);
  assert.equal(report.seats, players);
  assert.equal(report.regions.length, areas);
  assert.ok(report.regions.every((a) => a.steps > 0 && a.id !== owner));
  assert.equal(
    report.regions.reduce((sum, a) => sum + a.players, 0),
    players,
  );
  await click(page, "pause");
  await click(page, "resume");
  return report;
}

async function quickTest() {
  const page = await client("/");
  await click(page, "coop");
  await click(page, "debug");
  await click(page, "debug-quick");
  await live(page, 1, 3, 2);
  await countSockets(1);
  const narrow = await page.locator("#arena").boundingBox();
  assert.ok(narrow.width < page.viewportSize().width);
  const item = await page.locator("#item").textContent();
  await page.hover("#debug-map");
  await page.mouse.wheel(0, 200);
  assert.equal(await page.locator("#item").textContent(), item);
  await page.click("#debug-borders");
  assert.equal(await page.locator("#debug-borders").getAttribute("aria-pressed"), "false");
  await page.click("#debug-borders");
  await page.keyboard.press("F8");
  assert.equal((await page.locator("#arena").boundingBox()).width, page.viewportSize().width);
  await page.click("#debug-toggle");
  // Start across a real area edge. Using a barricade checks that both the
  // match and the adjusted camera input survive the handoff.
  const scale = narrow.width / (await page.locator("#arena").evaluate((c) => c.width));
  await page.keyboard.press("b");
  await page.mouse.click(narrow.width / 2, narrow.height / 2 + scale * 36, { button: "right" });
  const remaining = equipment[BARRICADE].capacity - 1 + " left";
  await page.waitForFunction((n) => document.querySelector("#amount").textContent === n, remaining);
  await page.keyboard.down("a");
  await page.waitForFunction(() =>
    document.querySelector("#debug-location").textContent.startsWith("In A1 "),
  );
  await page.keyboard.up("a");
  assert.match(await page.locator("#debug-log").textContent(), /Your area A2 → A1/);
  const before = await tick(page);
  await pass(page, 2);
  await live(page, 2, 3, 2);
  await advance(page, before + 6);
  assert.equal(await page.locator("#amount").textContent(), remaining);
  await countSockets(1);
  const code = await page.locator("#debug-copy").textContent();
  await page.click("#pause");
  await click(page, "host");
  assert.equal(new URL(await page.locator("#invite").inputValue()).pathname, "/join/" + code);
  await click(page, "resume");
  await live(page, 2, 3, 2);
  await inspect(page, 2, 3, 2);
  await pass(page, 1);
  await live(page, 1, 3, 2);
  await pass(page, 3);
  await live(page, 3, 3, 2);
  await drop(page, 3);
  await live(page, 1, 2, 1);
  await advance(page, before + 18);
  assert.equal(await page.locator("#amount").textContent(), remaining);
  assert.match(await page.locator("#debug-log").textContent(), /Match resumed/);
  await page.click("#debug-add");
  await live(page, 1, 3, 2);
  await page.click("#debug-add");
  await live(page, 1, 4, 3);
  await pass(page, 2);
  await live(page, 2, 4, 3);
  await page.click("#skip");
  // The debug timer can be skipped, but walkers still cross the map at normal speed.
  await page.waitForFunction(() => Number(document.querySelector("#kills").textContent) > 0, null, {
    timeout: 65_000,
  });
  const fighting = await tick(page);
  await pass(page, 1);
  await live(page, 1, 4, 3);
  await advance(page, fighting + 15);
  assert.equal(await page.locator("#number").textContent(), "Wave 01");
  await drop(page, 4);
  await live(page, 1, 3, 2);
  await advance(page, fighting + 28);
  // The host disappears without a leave message. Its right to run the room
  // expires before the remaining players can choose a replacement.
  await pass(page, 5);
  await live(page, 5, 3, 2);
  await countSockets(1);
  const cut = await tick(page);
  await page.click("#debug-cut");
  await page.waitForFunction(() =>
    document.querySelector("#debug-status").textContent.includes("Waiting for a new host"),
  );
  await live(page, 1, 2, 1);
  await advance(page, cut + 10);
  await countSockets(1);
  assert.match(await page.locator("#debug-log").textContent(), /Host P5 lost connection/);
  assert.ok(parseInt(await page.locator("#debug-time").textContent()) >= 8000);
  await page.click("#pause");
  await click(page, "home");
  await countSockets(0);
  assert.equal(await page.locator("#debug-panel, #debug-toggle").count(), 0);
  assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains("debug-open"))));
  await click(page, "coop");
  await click(page, "host");
  await page.locator("#invite").waitFor();
  await click(page, "start");
  await page.locator("#hud.opening").waitFor();
  assert.equal(await page.locator("#debug-panel, #debug-toggle").count(), 0);
  await page.locator("#notice small").waitFor();
  assert.equal(await page.locator("#number").textContent(), "Wave 01");
  assert.equal(await page.locator("#left").textContent(), "38 left");
  assert.equal(await page.locator("#skip").isHidden(), true);
  await page.click("#pause");
  await click(page, "home");
  await countSockets(0);
  await page.close();
  console.log("Quick test passed with handoffs, host loss, area growth, worker loss, combat and cleanup.");
}

async function invited() {
  const a = await client("/#debug");
  await a.fill("#player-name", "Host");
  await click(a, "debug-host");
  const invite = new URL(await a.locator("#invite").inputValue());
  const code = await a.locator("#code").textContent();
  const b = await client(invite.pathname + invite.hash, true);
  await b.locator("#players").waitFor();
  await b.fill("#player-name", "Friend");
  await b.locator("#player-name").blur();
  const c = await client("/");
  await click(c, "coop");
  await c.fill("#join-code", code);
  await click(c, "join");
  await a.waitForFunction(() => document.querySelector("#debug-ready")?.textContent.startsWith("2 of 2"));
  await click(a, "start");
  await b.locator("#debug-toggle").tap();
  const check = async (owner) => {
    await Promise.all([a, b, c].map((p, i) => live(p, owner, 3, 2, i + 1 === owner)));
    for (const [i, p] of [a, b, c].entries()) {
      assert.equal(await p.locator("#debug-players .route-icon").count(), 2);
      assert.equal(await p.locator(`[data-player="${i + 1}"] .route-icon`).count(), 0);
    }
    await countSockets(1);
  };
  await check(1);
  assert.match(await a.locator('[data-player="2"] bdi').textContent(), /Friend/);
  assert.equal(await b.locator("[data-drop]:visible").count(), 0);
  assert.ok(!(await b.locator("#debug-cut").isVisible()));
  // Refuse the next optional signaling upgrade. The original host and
  // all three game connections must stay playable and allow a retry.
  await c.evaluate(() => {
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(url, protocols) {
        window.WebSocket = Socket;
        super(new URL("/unavailable", url), protocols);
      }
    };
  });
  const before = await tick(a);
  await pass(a, 2);
  await a.waitForFunction(() => document.querySelector("#debug-status").textContent.includes("Try again"));
  await check(1);
  await advance(c, before + 6);
  await pass(a, 2);
  await check(2);
  await b.locator('[data-pass="1"]').tap();
  await check(1);
  await b.locator("#debug-close").tap();
  assert.ok(await b.locator("#debug-toggle").isVisible());
  await b.setViewportSize({ width: 844, height: 390 });
  await b.locator("#debug-toggle").tap();
  await pass(a, 3);
  await check(3);
  await c.close();
  await Promise.all(
    [a, b].map((p) =>
      p.waitForFunction(() => document.querySelector("#debug-count")?.textContent === "2 players"),
    ),
  );
  await countSockets(1);
  const next = await a.locator("#debug-host").textContent();
  assert.match(next, /Host P[12] · 1 area/);
  assert.equal(await b.locator("#debug-host").textContent(), next);
  await advance(a, (await tick(a)) + 6);
  console.log("Invite link and code passed with three independent browsers, touch handoff and tab exit.");
}
try {
  await quickTest();
  await invited();
  assert.deepEqual(errors, []);
  if (service) assert.deepEqual(service.calls, []);
} catch (error) {
  for (const p of pages) if (!p.isClosed()) console.error((await p.locator("body").innerText()).slice(-900));
  throw error;
} finally {
  await browser.close();
  if (server) await server.close();
  if (service) await service.worker.dispose();
}
