import assert from "node:assert/strict";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";

// Read the responses like a preview service. No game code or redirects run.
const server = process.argv[2] ? null : await serve({ port: 0 });
const site = process.argv[2] || "http://127.0.0.1:" + server.address().port;
const canonical = "https://blockandhorde.com";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const sockets = [];
  page.on("websocket", (ws) => sockets.push(ws.url()));
  for (const [path, card, title] of [
    ["/", "home", /^Block & Horde/],
    ["/join/ABC234", "invite", /^Join .*Block & Horde/],
    ["/architecture", "architecture", /^Who gets the crate when the host closes the tab\?$/],
  ]) {
    const url = new URL(path, site).href;
    const response = await page.goto(url);
    assert.equal(response.status(), 200);
    assert.equal(page.url(), url);
    assert.match((await response.text()).slice(0, 4096), /name="twitter:image:alt"/);
    const meta = await page
      .locator("head meta")
      .evaluateAll((tags) => tags.map((tag) => [tag.getAttribute("property") || tag.name, tag.content]));
    const tags = Object.fromEntries(meta);
    assert.equal(Object.keys(tags).length, meta.length);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), canonical + path);
    assert.equal(tags["og:url"], canonical + path);
    assert.equal(tags["og:type"], card === "architecture" ? "article" : "website");
    assert.equal(tags["og:site_name"], "Block & Horde");
    assert.equal(tags["og:locale"], "en_US");
    assert.match(tags["og:title"], title);
    assert.equal(tags["og:description"], tags.description);
    assert.equal(tags["og:image"], canonical + "/share/" + card + ".jpg");
    assert.equal(tags["og:image:url"], tags["og:image"]);
    assert.equal(tags["og:image:secure_url"], tags["og:image"]);
    assert.equal(tags["og:image:type"], "image/jpeg");
    assert.equal(tags["og:image:width"], "1200");
    assert.equal(tags["og:image:height"], "630");
    assert.equal(tags["twitter:card"], "summary_large_image");
    for (const name of ["title", "description", "image", "image:alt"]) {
      assert.ok(tags["og:" + name]);
      assert.doesNotMatch(tags["og:" + name], /ABC234/);
      assert.equal(tags["twitter:" + name], tags["og:" + name]);
    }
    if (card === "invite") assert.match(tags.robots, /noindex/);
    if (card === "home") assert.equal(await page.locator('a[href="/architecture"]').count(), 1);
    if (card === "architecture") {
      assert.equal(await page.locator("article h1").textContent(), tags["og:title"]);
      assert.equal(
        await page.locator("article time").getAttribute("datetime"),
        tags["article:published_time"],
      );
      assert.equal(await page.locator("article .diagram svg[aria-labelledby]").count(), 2);
      assert.equal(await page.locator("article .scene img").evaluate((img) => img.naturalWidth), 1200);
      assert.equal(await page.locator("article nav a").getAttribute("href"), "/");
      assert.equal(await page.locator("script").count(), 0);
    }
    const image = await page.goto(new URL(new URL(tags["og:image"]).pathname, site).href);
    assert.equal(image.status(), 200);
    assert.equal(image.headers()["content-type"], tags["og:image:type"]);
    assert.deepEqual(
      await page.locator("img").evaluate((img) => [img.naturalWidth, img.naturalHeight]),
      [1200, 630],
    );
    console.log("PASS", url, tags["og:title"], "and 1200 x 630 image without JavaScript");
  }
  // The home screen also uses Enter to start a solo run. A focused link
  // must still navigate, and moving to the article must not open a game.
  const reader = await browser.newPage({ viewport: { width: 568, height: 320 } });
  reader.on("websocket", (ws) => sockets.push(ws.url()));
  await reader.addInitScript(() => localStorage.setItem("bh-best", "123"));
  await reader.goto(new URL("/", site).href);
  const link = reader.getByRole("link", { name: "Behind the game" });
  await reader.evaluate(() => document.fonts.ready);
  const best = await reader.locator("#best").boundingBox();
  assert.ok(best.y + best.height <= (await link.boundingBox()).y, "score overlaps the article link");
  await link.press("Enter");
  await reader.waitForURL(new URL("/architecture", site).href);
  await reader.setViewportSize({ width: 320, height: 568 });
  assert.ok(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await reader.locator("article nav a").click();
  await link.waitFor();
  await reader.locator("[data-act=solo]").click();
  await reader.locator("#hud").waitFor();
  assert.equal(await link.isVisible(), false);
  assert.deepEqual(sockets, []);
  console.log("PASS article navigation, phone layout and return to play without a room");
} finally {
  await browser.close();
  server?.close();
}
