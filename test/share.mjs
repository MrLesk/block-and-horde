import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { serve } from "../scripts/serve.mjs";
import { crateReplay } from "../docs/examples/area-crate.mjs";
import { GAME_VERSION } from "../src/version.ts";

// Read the responses like a preview service. No game code or redirects run.
const server = process.argv[2] ? null : await serve({ port: 0 });
const site = process.argv[2] || "http://127.0.0.1:" + server.address().port;
const canonical = "https://blockandhorde.com";
const source = "https://github.com/MrLesk/block-and-horde";
const license = (await readFile(new URL("../LICENSE", import.meta.url), "utf8")).trim();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ javaScriptEnabled: false });
  const sockets = [];
  page.on("websocket", (ws) => sockets.push(ws.url()));
  for (const [path, card, title] of [
    ["/", "home", /^Block & Horde/],
    ["/map", "map", /^Inside Block & Horde/],
    ["/join/ABC234", "invite", /^Join .*Block & Horde/],
    ["/beat/12", "challenge", /^Can you beat wave 12 in Block & Horde\?$/],
    [
      "/architecture",
      "architecture",
      /^How we built a peer-to-peer multiplayer game that scales with its players$/,
    ],
  ]) {
    const url = new URL(path, site).href;
    const response = await page.goto(url);
    assert.equal(response.status(), 200);
    assert.equal(page.url(), url);
    const bytes = await response.body();
    const start = bytes.subarray(0, 4096);
    assert.ok(start.includes('name="twitter:image:alt"'), "Late or missing preview tags for " + url);
    // WhatsApp needs the entire head early. Apple Messages also limits the whole page.
    assert.ok(bytes.subarray(0, 300_000).includes("</head>"), "Incomplete preview head for " + url);
    assert.ok(bytes.length < 1_000_000, "Oversized preview page for " + url);
    const redirect = card === "invite" || card === "challenge";
    if (card === "home" || redirect) {
      assert.ok(start.includes("</head>"), "Incomplete preview head for " + url);
      assert.ok(bytes.length < 64 * 1024, "Oversized preview page for " + url);
    }
    if (!redirect) {
      assert.ok(bytes.includes(license), "Missing project license in " + card);
      if (card !== "map") {
        const code = page.getByRole("link", { name: /GitHub/ });
        assert.equal(await code.getAttribute("href"), source);
        assert.ok(await code.isVisible());
      }
    }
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
    const preview = new URL(tags["og:image"]);
    assert.equal(preview.origin, canonical);
    assert.equal(preview.pathname, "/share/" + card + ".jpg");
    assert.ok(preview.searchParams.has("v"));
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
    if (redirect) assert.match(tags.robots, /noindex/);
    if (card === "home" || card === "invite") {
      assert.match(tags.description, /zombies?|zombie waves/i);
      assert.match(tags.description, /build/i);
      // Only a challenge link should give the reader a fixed wave to beat.
      for (const key of ["og:title", "og:description", "og:image:alt"])
        assert.doesNotMatch(tags[key], /\b(?:wave\s*#?\d+|\d+\s+waves?)\b/i);
    }
    if (card === "home") assert.equal(await page.locator('a[href="/architecture"]').count(), 1);
    if (card === "architecture") {
      assert.equal(await page.locator("article h1").textContent(), tags["og:title"]);
      assert.equal(
        await page.locator("article time").getAttribute("datetime"),
        tags["article:published_time"],
      );
      assert.equal(await page.locator("article figure > svg[aria-labelledby]").count(), 11);
      assert.equal(await page.locator("article .diagram svg desc").count(), 11);
      assert.equal(await page.locator("article .picture img").count(), 3);
      assert.ok(
        await page
          .locator("article .picture img, article .camp img")
          .evaluateAll((images) =>
            images.every(
              (im) =>
                im.alt &&
                im.complete &&
                im.naturalWidth === Number(im.getAttribute("width")) &&
                im.naturalWidth > 100,
            ),
          ),
      );
      assert.ok(tags["article:modified_time"] >= tags["article:published_time"]);
      assert.match(
        await page.locator("article .note").textContent(),
        new RegExp("version " + GAME_VERSION + " of"),
      );
      const jump = page.getByRole("link", { name: "Try the replay" });
      await jump.click();
      assert.equal(new URL(page.url()).hash, "#replay");
      assert.ok(await page.locator("#replay").evaluate((el) => el.getBoundingClientRect().top < innerHeight));
      assert.ok(await page.locator("#result-12").isVisible());
      const steps = crateReplay();
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 720 });
        await page.evaluate(() => document.fonts.ready);
        for (const [i, s] of steps.entries()) {
          const label = page.locator('label[for="step-' + s.step + '"]');
          assert.ok((await label.boundingBox()).height >= 44);
          await label.click();
          const active = page.locator(".panes>div:visible");
          assert.equal(await active.getAttribute("id"), "result-" + s.step);
          assert.deepEqual(
            await active.locator(".row-score b").allTextContents(),
            [s.hostLost9, s.hostLost10, s.restored9, s.restored10].map(String),
          );
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            "Overflow on step " + s.step + " at " + width,
          );
          if (i === 0) {
            await page.keyboard.press("ArrowRight");
            assert.ok(await page.locator("#result-" + steps[1].step).isVisible());
          }
        }
      }
      console.log("PASS eight replay steps and both failures on phone and desktop");
      assert.equal(await page.locator("article .one-crate img").evaluate((img) => img.naturalWidth), 1200);
      assert.equal(await page.locator("article nav a.play").getAttribute("href"), "/");
      assert.equal(await page.locator("article nav .map-link a").getAttribute("href"), "/map");
      assert.equal(await page.locator("article .zone-view svg[aria-labelledby] desc").count(), 1);
      assert.equal(await page.locator("script").count(), 0);
    }
    const image = await page.goto(new URL(preview.pathname + preview.search, site).href);
    assert.equal(image.status(), 200);
    assert.equal(image.headers()["content-type"], tags["og:image:type"]);
    assert.ok((await image.body()).length < 600_000, "Preview image exceeds WhatsApp's limit on " + url);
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
  // Keep the smoke test local, including when a link opens a new tab.
  await reader
    .context()
    .route(source, (route) => route.fulfill({ contentType: "text/html", body: "GitHub" }));
  // The return-to-play check should never start a ranked run on the public site.
  await reader.route(new URL("/api/run", site).href, (route) => route.fulfill({ json: {} }));
  await reader.goto(new URL("/", site).href);
  assert.equal(await reader.locator("#cover .game-version:visible").innerText(), "v" + GAME_VERSION);
  await reader.evaluate(() => document.fonts.ready);
  const code = reader.getByRole("link", { name: /GitHub/ });
  await reader.setViewportSize({ width: 480, height: 320 });
  const guide = await reader.locator(".home-links").boundingBox();
  const story = await reader.locator(".story-links").boundingBox();
  assert.ok(guide.x + guide.width <= story.x || guide.y + guide.height <= story.y, "menu overlaps links");
  const [github] = await Promise.all([reader.waitForEvent("popup"), code.press("Enter")]);
  await github.waitForURL(source);
  assert.equal(await github.evaluate(() => window.opener), null);
  assert.equal(await github.evaluate(() => document.referrer), "");
  await github.close();
  assert.ok(await reader.locator("#home").isVisible());
  await reader.setViewportSize({ width: 568, height: 320 });
  await reader.addInitScript(() => localStorage.setItem("bh-best", "12345"));
  await reader.goto(new URL("/", site).href);
  const link = reader.getByRole("link", { name: "Behind the game" });
  await reader.evaluate(() => document.fonts.ready);
  await reader.locator("#best").waitFor();
  const best = await reader.locator("#best").boundingBox();
  assert.ok(best.y + best.height <= (await link.boundingBox()).y, "score overlaps the article link");
  await link.press("Enter");
  await reader.waitForURL(new URL("/architecture", site).href);
  await reader.setViewportSize({ width: 320, height: 568 });
  assert.ok(await reader.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await reader.locator("article nav a.play").click();
  // The article link is static. Wait for the game script to restore the saved score.
  await reader.locator("#best").waitFor();
  await reader.evaluate(() => document.fonts.ready);
  const score = await reader.locator("#best").boundingBox();
  assert.ok(score.x + score.width <= (await link.boundingBox()).x, "score overlaps links in portrait");
  await code.click({ trial: true });
  await reader.locator("[data-act=solo]").click();
  await reader.locator("#hud").waitFor();
  assert.equal(await link.isVisible(), false);
  assert.equal(await code.isVisible(), false);
  assert.deepEqual(sockets, []);
  console.log("PASS article navigation, phone layout and return to play without a room");

  const challenger = await browser.newPage({
    viewport: { width: 320, height: 568 },
    isMobile: true,
    hasTouch: true,
  });
  challenger.on("websocket", (ws) => sockets.push(ws.url()));
  await challenger.route(new URL("/api/run", site).href, (route) => route.fulfill({ json: {} }));
  const target = new URL("/beat/12", site).href;
  await challenger.goto(target);
  await challenger.locator("#survivor").waitFor();
  assert.equal(challenger.url(), target);
  const accept = challenger.getByRole("button", { name: "Beat wave 12 in solo play" });
  assert.equal(await accept.innerText(), "BEAT WAVE 12");
  assert.ok(await accept.evaluate((button) => button.scrollWidth <= button.clientWidth));
  await challenger.tap("[data-act=field]");
  await challenger.locator("#field").waitFor();
  assert.equal(new URL(challenger.url()).pathname, "/");
  await challenger.tap("[data-act=field-close]");
  await challenger.waitForURL(target);
  await challenger.tap("[data-act=leaderboard]");
  await challenger.waitForURL(new URL("/#leaderboard", site).href);
  await challenger.tap("[data-act=scores-close]");
  await challenger.waitForURL(target);
  await accept.tap();
  await challenger.locator("#hud.opening").waitFor();
  assert.equal(await challenger.locator("#number").textContent(), "Wave 01");
  assert.equal(new URL(challenger.url()).pathname, "/");
  assert.deepEqual(sockets, []);
  console.log("PASS challenge links show the target and start a fresh run at wave 1");
} finally {
  await browser.close();
  server?.close();
}
