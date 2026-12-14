// Read-only smoke test for the Groma export and its site navigation.
// Never creates a game, even when called with the public URL.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { serve } from "../scripts/serve.mjs";

const server = process.argv[2] ? null : await serve({ port: 0 });
const site = new URL(process.argv[2] || "http://127.0.0.1:" + server.address().port).origin;
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch({ executablePath: process.env.WEBKIT_PATH });
const errors = [];
const requests = [];
const watch = (page) => {
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("websocket", (ws) => errors.push("unexpected connection " + ws.url()));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (!/^https?:/.test(url.protocol)) return;
    if (url.origin !== site || url.pathname === "/signal") errors.push("unexpected request " + url.pathname);
    requests.push(url.pathname);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(response.status() + " " + new URL(response.url()).pathname);
  });
};
async function ready(page) {
  await page.locator(".stage.ready").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(
    () => document.querySelector("iframe").contentDocument?.querySelectorAll("#map .building").length > 0,
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(
    await page.evaluate(() => {
      const doc = document.querySelector("iframe").contentDocument;
      return (
        doc.body.dataset.delivery === "published" &&
        doc.body.classList.contains("hud-hidden") &&
        doc.documentElement.scrollWidth <= doc.defaultView.innerWidth
      );
    }),
  );
}
async function pointsTo(page, key, value, number) {
  await page
    .waitForFunction(
      ([key, value, n]) => {
        const params = new URLSearchParams(document.querySelector("iframe").dataset.selection);
        return params.get(key) === value && (!n || String(n) === params.get("step"));
      },
      [key, value, number],
    )
    .catch(async (error) => {
      console.error(
        "Expected map view",
        key,
        value,
        number,
        "current",
        new URL(page.url()).search,
        await page.evaluate(() => document.querySelector("iframe")?.dataset.selection),
        errors.slice(0, 4),
      );
      throw error;
    });
}
try {
  const staticPage = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  watch(staticPage);
  await staticPage.goto(site + "/map");
  assert.equal(
    await staticPage.locator('link[rel="canonical"]').getAttribute("href"),
    "https://blockandhorde.com/map",
  );
  assert.equal(await staticPage.locator("noscript details").count(), 6);
  assert.equal(await staticPage.locator("noscript li").count(), 46);
  const imageURL = await staticPage.locator('meta[property="og:image"]').getAttribute("content");
  const cover = await staticPage.request.get(site + new URL(imageURL).pathname);
  assert.equal(cover.status(), 200);
  assert.equal((await cover.body()).readUInt32BE(16), 1200);
  assert.equal((await cover.body()).readUInt32BE(20), 630);
  await staticPage.close();
  assert.ok(!requests.some((p) => p.startsWith("/atlas/")));
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true });
  watch(page);
  await page.addInitScript(() => localStorage.setItem("bh-best", "12345"));
  await page.goto(site + "/");
  await page.evaluate(() => document.fonts.ready);
  const link = page.getByRole("link", { name: "Architecture map" });
  const best = await page.locator("#best").boundingBox(),
    story = await page.locator(".story-links").boundingBox();
  assert.ok(best.x + best.width <= story.x);
  await link.tap();
  await ready(page);
  await pointsTo(page, "system", "block-horde");
  await page.locator('[href="/map?flow=claim-a-crate"]').first().tap();
  await pointsTo(page, "flow", "claim-a-crate", 1);
  await page.locator(".track a").nth(2).tap();
  await pointsTo(page, "flow", "claim-a-crate", 3);
  assert.match(await page.locator(".action").innerText(), /step 14/);
  const next = await page.locator(".pager .gold").boundingBox();
  assert.ok(next.y + next.height <= 568, "Next step off screen at 320 pixels");
  await page.locator(".pager .gold").tap();
  await pointsTo(page, "flow", "claim-a-crate", 4);
  await page.locator(".journey .chip").last().tap();
  await pointsTo(page, "component", "scene-changes");
  await page.locator("#detail .all").first().tap();
  await pointsTo(page, "flow", "claim-a-crate", 4);
  await page.locator("#theme").tap();
  await ready(page);
  await pointsTo(page, "theme", "paper");
  await page.locator('[data-view="2d"]').tap();
  await pointsTo(page, "view", "2d");
  await page.locator("#detail .all").first().tap();
  await page.locator("#parts").tap();
  await page.locator('#directory [href="/map?part=game-browser"]').tap();
  await pointsTo(page, "container", "game-browser");
  await page.locator("header .article").tap();
  await page.locator('a[href*="map?flow=claim-a-crate"]').tap();
  await ready(page);
  await pointsTo(page, "flow", "claim-a-crate", 3);
  // Follow a real building in the exported drawing, then return to the
  // same step with the browser's own Back command.
  await page.frameLocator("#atlas").locator('#map g.building[data-id="game-rules"]').tap();
  await pointsTo(page, "component", "game-rules");
  assert.equal(await page.locator("#detail h2").innerText(), "Fight and loot");
  await page.goBack();
  await pointsTo(page, "flow", "claim-a-crate", 3);
  await page.close();
  console.log("PASS menu, mobile map, article link, text-only walkthroughs and share preview");
  const desktop = await browser.newPage({ viewport: { width: 1344, height: 820 } });
  watch(desktop);
  await desktop.goto(site + "/architecture");
  await desktop.locator(".map-link a").click();
  await ready(desktop);
  const overview = desktop.locator('#markers a[href="/map?part=game-browser"]');
  await overview.click();
  await pointsTo(desktop, "container", "game-browser");
  await desktop.locator("#detail .all").last().click();
  await desktop.locator("#stories").click();
  const data = await desktop.evaluate(() => JSON.parse(document.querySelector("#guide-data").textContent));
  const sourcesBefore = requests.filter((p) => p === "/atlas/render.js").length;
  let stepCount = 0;
  for (const flow of data.flows) {
    await desktop.locator('#list a[href="/map?flow=' + flow.id + '"]').click();
    for (const [i, step] of flow.steps.entries()) {
      await pointsTo(desktop, "flow", flow.id, i + 1);
      assert.equal(await desktop.locator(".action").innerText(), step.action);
      assert.equal(await desktop.locator(".track [aria-current]").count(), 1);
      const positions = await desktop
        .locator(".journey a")
        .evaluateAll((links) => links.map((a) => new URL(a.href).searchParams.get("part")));
      assert.deepEqual(positions, [step.source, step.target]);
      await desktop.locator(".pager .gold").click();
      stepCount++;
    }
    await pointsTo(desktop, "system", "block-horde");
  }
  assert.equal(sourcesBefore, requests.filter((p) => p === "/atlas/render.js").length);
  assert.ok(requests.every((path) => !["/atlas/snapshot.js", "/atlas/version.js"].includes(path)));
  assert.deepEqual(errors, []);
  console.log(
    "PASS",
    site,
    engine.name(),
    stepCount,
    "map steps. No game sockets, viewer reloads or polling during the walkthroughs.",
  );
} finally {
  await browser.close();
  server?.close();
}
