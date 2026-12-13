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
  for (const [path, card] of [
    ["/", "home"],
    ["/join/ABC234", "invite"],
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
    assert.equal(tags["og:type"], "website");
    assert.equal(tags["og:site_name"], "Block & Horde");
    assert.equal(tags["og:locale"], "en_US");
    assert.match(tags["og:title"], card === "home" ? /^Block & Horde/ : /^Join .*Block & Horde/);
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
    const image = await page.goto(new URL(new URL(tags["og:image"]).pathname, site).href);
    assert.equal(image.status(), 200);
    assert.equal(image.headers()["content-type"], tags["og:image:type"]);
    assert.deepEqual(
      await page.locator("img").evaluate((img) => [img.naturalWidth, img.naturalHeight]),
      [1200, 630],
    );
    console.log("PASS", url, tags["og:title"], "and 1200 x 630 image without JavaScript");
  }
  assert.deepEqual(sockets, []);
} finally {
  await browser.close();
  server?.close();
}
