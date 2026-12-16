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
async function checkOverlayZoom(page) {
  await page.locator('#markers a[href="/map?part=game-site"]').waitFor();
  const checks = await page.evaluate(() => {
    const frame = document.querySelector("#atlas");
    const { camera } = frame.contentWindow;
    const bounds = frame.getBoundingClientRect();
    const results = [];
    for (const control of document.querySelectorAll(".stage a, .stage button")) {
      if (!control.offsetWidth) continue;
      const box = control.getBoundingClientRect();
      const clientX = Math.floor(box.left + box.width / 2);
      const clientY = Math.floor(box.top + box.height / 2);
      const hit = document.elementFromPoint(clientX, clientY);
      const wheel = (deltaY, key) =>
        hit.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX, clientY, deltaY, [key]: true }),
        );
      for (const key of ["ctrlKey", "metaKey"]) {
        const before = camera.current;
        const canceled = !wheel(-30, key);
        const after = camera.current;
        const ratio = after.k / before.k;
        const x = clientX - bounds.left;
        const y = clientY - bounds.top;
        const drift = Math.hypot(after.x + (x - before.x) * ratio - x, after.y + (y - before.y) * ratio - y);
        results.push({
          name: (control.title || control.textContent.trim()) + " " + key,
          ok: control.contains(hit) && canceled && ratio > 1 && drift < 1,
        });
        results.push({
          name: (control.title || control.textContent.trim()) + " reverse " + key,
          ok: !wheel(30, key) && Math.abs(camera.current.k - before.k) < 0.0001,
        });
      }
    }
    const theme = document.querySelector("#theme svg");
    const beforePan = camera.current;
    const pan = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 9, deltaY: 17 });
    results.push({
      name: "unmodified wheel pans over icons",
      ok:
        !theme.dispatchEvent(pan) &&
        camera.current.x === beforePan.x - 9 &&
        camera.current.y === beforePan.y - 17,
    });
    const gesture = (type, scale) =>
      theme.dispatchEvent(
        Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
          clientX: bounds.left + 100,
          clientY: bounds.top + 40,
          scale,
        }),
      );
    const initial = camera.current.k;
    const handled = [
      gesture("gesturestart", 1),
      gesture("gesturechange", 1.1),
      gesture("gesturechange", 1.2),
      gesture("gestureend", 1.2),
    ];
    results.push({
      name: "Safari pinch",
      ok: !handled.some(Boolean) && Math.abs(camera.current.k / initial - 1.2) < 0.001,
    });
    const outside = new WheelEvent("wheel", { ctrlKey: true, deltaY: 10, bubbles: true, cancelable: true });
    results.push({
      name: "guide keeps browser zoom",
      ok: document.querySelector("#guide").dispatchEvent(outside),
    });
    return results;
  });
  assert.ok(checks.some(({ name }) => name === "Game site ctrlKey"));
  for (const { name, ok } of checks) assert.ok(ok, "Zoom check failed for " + name);
  await page.locator('[data-camera="fit"]').click();
  console.log("PASS zoom at the pointer across map overlays, wheel panning and normal zoom in the guide");
}

async function checkTouchZoom(page) {
  // Real touch input can split across documents when only one finger hits a label.
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const pin = page.locator('#markers a[href="/map?part=game-site"]');
  const mapWidth = () =>
    page
      .frameLocator("#atlas")
      .locator('#map [data-id="game-site"]')
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
  let fittedWidth;
  for (const labelFirst of [true, false]) {
    await page.waitForFunction(() => {
      const { current, target } = document.querySelector("#atlas").contentWindow.camera;
      return current.k === target.k;
    });
    await pin.waitFor();
    const box = await pin.boundingBox();
    const label = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // The exported layout can move a second label onto the same row.
    // Aim into the iframe so we always exercise both input paths.
    const delta = await page.evaluate(({ x, y }) => {
      const frame = document.querySelector("#atlas");
      return [75, -75, 96, -96].find((d) => document.elementFromPoint(x + d, y) === frame);
    }, label);
    assert.ok(delta, "Map surface is reachable beside the label");
    const map = { id: 2, x: label.x + delta, y: label.y };
    const first = labelFirst ? label : map;
    const second = labelFirst ? map : label;
    const width = await mapWidth();
    fittedWidth ??= width;
    await touch("touchStart", first);
    await touch("touchStart", first, second);
    for (let i = 1; i <= 5; i++)
      await touch("touchMove", first, { ...second, x: second.x + (labelFirst ? i : -i) * delta * 0.09 });
    await touch("touchEnd");
    await page.waitForFunction((width) => {
      const map = document.querySelector("#atlas").contentDocument;
      return map.querySelector('#map [data-id="game-site"]').getBoundingClientRect().width > width * 1.25;
    }, width);
    assert.equal(await page.evaluate(() => visualViewport.scale), 1);
    assert.equal(page.url(), site + "/map");
    await page.locator('[data-camera="fit"]').tap();
    // Fit is sent to the iframe by postMessage. Wait for the drawing to
    // return to its original scale before measuring the next pinch.
    await page.waitForFunction((initial) => {
      const map = document.querySelector("#atlas").contentDocument;
      const rect = map.querySelector('#map [data-id="game-site"]').getBoundingClientRect();
      return Math.abs(rect.width - initial) < 0.1;
    }, fittedWidth);
  }
  await session.detach();
  console.log("PASS touch pinch starting on either the label or the map without zooming the page");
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
  assert.equal(await staticPage.locator("noscript details").count(), 7);
  assert.equal(await staticPage.locator("noscript li").count(), 51);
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
  if (engine === chromium) await checkTouchZoom(page);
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
  await checkOverlayZoom(desktop);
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
