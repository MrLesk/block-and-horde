import assert from "node:assert/strict";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";

// Use a browser-only hostname so the test exercises a shareable URL without
// exposing the local server to the network. A live site can also be supplied.
const server = process.argv[2] ? null : await serve({ port: 0 });
const site = process.argv[2] || "http://lobby.test:" + server.address().port + "/index.html?play=1";
const browser = await chromium.launch({
  args: server ? ["--host-resolver-rules=MAP lobby.test 127.0.0.1", "--no-proxy-server"] : [],
});
const guestBrowser =
  !server && process.env.BROWSER === "webkit"
    ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH })
    : browser;
try {
  const host = await browser.newPage();
  const guest = await guestBrowser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  for (const page of [host, guest]) page.on("pageerror", (e) => errors.push(e.message));
  const click = (action) => host.locator('#panel [data-act="' + action + '"]:visible').click();
  const qr = host.locator("#invite-qr");
  async function scan() {
    // Decode the actual displayed pixels independently of the game's encoder.
    const { data, width, height } = PNG.sync.read(await qr.screenshot({ scale: "css" }));
    const decoded = jsQR(data, width, height)?.data;
    assert.ok(decoded, "The displayed QR code should be readable");
    const expected = new URL("/join/" + (await host.locator("#code").textContent()), site);
    assert.equal(decoded, expected.href);
    assert.equal(decoded, await host.locator("#invite").inputValue());
    return decoded;
  }
  async function create() {
    await host.click("[data-act=coop]");
    await click("host");
    return scan();
  }
  await host.goto(site);
  const first = await create();
  assert.equal(await host.locator("#player-name").inputValue(), "");
  await click("home");
  await host.click("[data-act=coop]");
  await host.fill("#player-name", "  Alex ");
  await host.press("#player-name", "Enter");
  assert.equal(await host.locator("#player-name").inputValue(), "Alex");
  await host.reload();
  await host.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data) => {
        window.sentInvite = data;
      },
    });
  });
  const invite = await create();
  assert.equal(await host.locator("#player-name").inputValue(), "Alex");
  assert.notEqual(invite, first);
  await host.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value) => (window.copiedInvite = value) },
    });
  });
  await click("share-room");
  const sent = await host.evaluate(() => window.sentInvite);
  assert.equal(sent.url, invite);
  assert.match(sent.text, /zombies/);
  assert.doesNotMatch(JSON.stringify(sent), /Alex|#match=|play=1/);
  assert.equal(await host.evaluate(() => window.copiedInvite), undefined);
  await click("copy");
  assert.equal(await host.evaluate(() => window.copiedInvite), invite);
  assert.equal(await host.locator("#copy-label").textContent(), "Link copied!");
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [1280, 720],
  ]) {
    await host.setViewportSize({ width, height });
    assert.equal(await scan(), invite);
    assert.ok(
      await host
        .locator(".invite-actions button")
        .evaluateAll(
          (buttons) => buttons.length === 2 && buttons.every((btn) => btn.scrollWidth <= btn.clientWidth),
        ),
    );
    assert.ok(
      await host.locator("#panel").evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    );
  }
  await guest.goto(invite);
  await host.locator("#lobby-guests li").waitFor();
  assert.equal(await host.locator("#lobby-guests span").textContent(), "Not ready");
  await host.setViewportSize({ width: 568, height: 320 });
  assert.ok(await host.locator("#panel").evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
  await host.setViewportSize({ width: 1280, height: 720 });
  await guest.click("[data-act=ready]");
  await host.waitForFunction(() => document.getElementById("players")?.textContent === "2 players ready");
  await guest.locator("#players").waitFor();
  assert.equal(guest.url(), invite);
  assert.equal(await guest.locator("#invite-qr").count(), 0);
  for (const p of [host, guest]) assert.equal(await p.locator("#lobby-route, .mate").count(), 0);
  await guest.fill("#player-name", "Zoë");
  await guest.press("#player-name", "Enter");
  assert.equal(await scan(), invite);
  await click("start");
  await guest.locator("#arena").waitFor({ state: "visible" });
  assert.equal(await guest.locator("#teammates bdi").textContent(), "Alex");
  await guest.waitForFunction(() => {
    const tag = document.querySelector("#teammates bdi");
    return (
      tag?.nextElementSibling?.textContent.includes("HP") &&
      tag.clientWidth >= tag.scrollWidth &&
      tag.clientWidth > 0
    );
  });
  await host.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Zoë");
  await host.click("#pause");
  await guest.fill("#player-name", "Alex");
  await guest.press("#player-name", "Enter");
  await host.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Alex #2");
  await guest.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Alex #1");
  await guest.fill("#player-name", "   ");
  await guest.press("#player-name", "Enter");
  await host.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "P2");
  await guest.waitForFunction(() => document.querySelector("#teammates bdi")?.textContent === "Alex");
  await click("host");
  await host.evaluate(() => {
    delete window.sentInvite;
  });
  await click("share-room");
  assert.equal(await host.evaluate(() => window.sentInvite.url), invite);
  await click("copy");
  assert.equal(await host.evaluate(() => window.copiedInvite), invite);
  assert.equal(await scan(), invite);
  await click("resume");
  assert.equal(await qr.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS lobby QR scan, mobile layouts, saved and optional names, duplicate names, clearing and in-game invite",
    guestBrowser.browserType().name(),
  );
} finally {
  if (guestBrowser !== browser) await guestBrowser.close();
  await browser.close();
  server?.close();
}
