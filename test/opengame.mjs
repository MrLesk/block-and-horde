// Use separate browser origins like the shipped OpenGame page and the Cloudflare site.
// The game talks only to the local Worker and its temporary leaderboard.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { chromium, webkit } from "playwright";
import { BARRICADE, equipment } from "../src/game.ts";
import { bundle } from "../scripts/build.mjs";
import { localSignalWorker } from "./signal-worker.mjs";

assert.ok(!process.env.SIGNAL_URL && !process.env.STUN_URL, "Use only local signaling");
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch();
const server = createServer();
let worker;
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const gameOrigin = "http://127.0.0.1:" + server.address().port;
  ({ worker } = await localSignalWorker(false, await bundle({ hosted: true }), { gameOrigin }));
  const openGameServer = (await worker.ready).origin;
  const html = await bundle({ openGameServer });
  server.on("request", (_, response) => {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(html);
  });
  const errors = [];
  const open = async (url, phone = false) => {
    const page = await browser.newPage(
      phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {},
    );
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    return page;
  };
  const click = (p, action) =>
    p
      .locator('[data-act="' + action + '"]:visible')
      .first()
      .click();
  const host = await open(gameOrigin);
  // Without an OpenGame session the player should start with an optional, empty name.
  assert.equal(await host.inputValue("#player-name"), "");
  await host.setViewportSize({ width: 568, height: 320 });
  assert.ok(await host.locator("#player-name").evaluate((input) => input.clientWidth >= 74));
  await click(host, "survivor");
  await host.fill("#survivor-name", "Ranger");
  await host.click('[data-preset="Scout"]');
  await host.click("#survivors form button");
  assert.equal(await host.inputValue("#player-name"), "Ranger");
  await host.setViewportSize({ width: 1280, height: 720 });
  const name = "Ranger_1234567890123";
  await host.fill("#player-name", name);
  await click(host, "survivor");
  assert.equal(await host.inputValue("#survivor-name"), name);
  await host.press("#survivor-name", "Escape");
  await click(host, "solo");
  // The initial count appears before the first tick that qualifies the score.
  await host.locator("#notice span", { hasText: "Wave 1" }).waitFor();
  assert.equal(await host.textContent("#left"), "38 left");
  await click(host, "pause");
  assert.equal(await host.inputValue("#player-name"), name);
  assert.match(await host.getAttribute("#survivor", "aria-label"), /Scout/);
  await click(host, "home");
  await click(host, "leaderboard");
  await host.locator("#scores tbody tr").filter({ hasText: name }).waitFor();
  await click(host, "scores-close");
  await click(host, "coop");
  await click(host, "host");
  const code = await host.locator("#code").innerText();
  assert.match(code, /^[A-Z2-9]{6}$/);
  // The hosted invite route joins the same room as the OpenGame export.
  const guest = await open(openGameServer + "/join/" + code, true);
  await guest.click("[data-act=ready]");
  await host.waitForFunction(() => document.querySelector("#players")?.textContent === "2 players ready");
  await click(host, "start");
  await guest.waitForSelector("#arena:visible");
  await guest.waitForFunction((name) => document.querySelector("#teammates bdi")?.textContent === name, name);
  await guest.tap("button[data-group=Build]");
  assert.equal(await guest.textContent("#item"), "Barricade");
  await guest.touchscreen.tap(195, 485);
  await guest.waitForFunction(
    (n) => document.querySelector("#amount").textContent === n,
    equipment[BARRICADE].capacity - 1 + " left",
  );
  await host.keyboard.press("b");
  assert.equal(await host.locator("#amount").textContent(), equipment[BARRICADE].capacity + " left");
  await click(host, "pause");
  await guest.waitForSelector('[data-act="home"]:visible');
  assert.deepEqual(errors, []);
  console.log(
    "PASS OpenGame name, cross-site score, website guest, touch building and shared pause",
    engine.name(),
  );
} finally {
  await browser.close();
  server.close();
  await worker?.dispose();
}
