// Read-only browser checks for the standalone and hosted illustrated article.
import { strict as assert } from "node:assert";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright";
import { crateReplay } from "../docs/examples/area-crate.mjs";
const args = process.argv.slice(2);
const url =
  args.find((s) => s.startsWith("http")) ?? pathToFileURL(resolve("docs/architecture-article.html")).href;
const output = args.find((s) => s.startsWith("--shots="))?.slice(8);
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {});
const frames = crateReplay();
try {
  const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("websocket", (ws) => errors.push("unexpected socket " + ws.url()));
  page.on("request", (r) => {
    if (r.url() === url || r.url().startsWith("data:")) return;
    if (
      url.startsWith("http") &&
      r.resourceType() === "image" &&
      r.url().startsWith(new URL("/article/", url).href)
    )
      return;
    errors.push(r.url());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  const result = await page.goto(url);
  if (url.startsWith("http")) assert.equal(result.status(), 200);
  await page.evaluate(() => document.fonts.ready);
  if (output) await mkdir(output, { recursive: true });
  assert.equal(
    await page.locator("article h1").textContent(),
    "How we built a peer-to-peer multiplayer game that scales with its players",
  );
  assert.equal(await page.locator("article script").count(), 0);
  assert.equal(await page.locator(".story > section").count(), 10);
  assert.ok(await page.locator("header .assignment.split").isVisible());
  assert.ok(await page.locator("#result-12").isVisible());
  assert.ok(await page.locator("#who-runs-the-fight #area-map").isVisible());
  assert.match(
    await page.locator("#who-runs-the-fight h2").textContent(),
    /Who runs the fight when 100 players join\?/,
  );
  assert.ok(await page.locator("#two-players-one-crate #replay").isVisible());
  assert.deepEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll("a[href^='#']")]
        .filter((a) => !document.getElementById(a.hash.slice(1)))
        .map((a) => a.hash),
    ),
    [],
  );
  assert.deepEqual(
    await page.evaluate(() =>
      [...document.querySelectorAll("img")]
        .filter((i) => !i.complete || !i.naturalWidth || !i.hasAttribute("alt"))
        .map((i) => i.alt),
    ),
    [],
  );
  for (const width of [1366, 390, 320, 375, 640, 768, 920, 921, 1024, 1440]) {
    await page.setViewportSize({ width, height: width >= 920 ? 900 : 844 });
    const shots = output && [1366, 390, 320, 921].includes(width);
    const screen = async (label, locator) => {
      if (!shots) return;
      const path = output + "/" + engine.name() + "-" + width + "-" + label + ".png";
      if (locator) await locator.screenshot({ path });
      else await page.screenshot({ path });
    };
    await page.evaluate(() => window.scrollTo(0, 0));
    await screen("top");
    await screen("start", page.locator("#the-game"));
    const fits = async (name) =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "Overflow in " + name + " at " + width,
      );
    await fits("article");
    for (const [view, browsers] of [
      ["solo", ["A"]],
      ["transfer", ["B", "E", "D"]],
      ["split", ["B", "C", "D"]],
    ]) {
      const label = page.locator('label[for="' + view + '"]');
      assert.ok((await label.boundingBox()).height >= 44);
      await label.click();
      assert.equal(await label.evaluate((el) => getComputedStyle(el).color), "rgb(18, 15, 33)");
      assert.equal(await page.locator("header .assignment:visible").count(), 1);
      assert.deepEqual(
        await page.locator("header .assignment:visible text").allTextContents(),
        browsers.map((b) => "Browser " + b),
      );
      assert.ok(await page.locator(".owners-note ." + view).isVisible());
      await fits(view);
      if (view === "transfer") await screen("handover", page.locator(".ownership"));
    }
    for (const name of ["owners", "players", "zombies"]) {
      await page.locator('label[for="' + name + '"]').click();
      assert.deepEqual(
        await page.locator(".layer:visible").evaluateAll((els) => els.map((e) => e.getAttribute("class"))),
        ["layer " + name],
      );
      assert.ok(await page.locator(".map-notes ." + name).isVisible());
      assert.equal(await page.locator(".layer:visible text").count(), 13);
      await fits(name);
    }
    await screen("map", page.locator(".zone-view"));
    await page.locator('label[for="owners"]').click();
    for (const name of ["build", "revive", "siege"]) {
      await page.locator('label[for="' + name + '"]').click();
      assert.equal(await page.locator(".camp-stage:visible").count(), 1);
      assert.ok(await page.locator(".camp-stage." + name + " img").isVisible());
      await fits(name);
    }
    for (const section of ["#when-the-arena-splits", "#how-fast-does-it-feel"]) {
      const details = page.locator(section + " details");
      await details.locator("summary").click();
      assert.ok(await details.locator("table").isVisible());
      await fits(section + " details");
      await details.locator("summary").click();
    }
    const replay = await page.locator("#replay").boundingBox();
    const title = await page.locator("#replay legend").boundingBox();
    const hint = await page.locator("#replay .hint").boundingBox();
    assert.ok(title.y >= replay.y + 12, "Replay title touches the top border at " + width);
    assert.ok(title.y + title.height <= hint.y && Math.abs(title.x - hint.x) < 1, "Misaligned replay title");
    for (const { step, displayed, hostLost9, hostLost10, restored9, restored10 } of frames) {
      const button = page.locator('label[for="step-' + step + '"]');
      assert.ok((await button.boundingBox()).height >= 44);
      await button.click();
      const active = page.locator(".panes>div:visible");
      assert.equal(await active.getAttribute("id"), "result-" + step);
      assert.equal(await active.locator(".readout strong").textContent(), String(displayed));
      assert.deepEqual(
        await active.locator(".row-score b").allTextContents(),
        [hostLost9, hostLost10, restored9, restored10].map(String),
      );
      if (step === 14) await screen("replay", page.locator(".race"));
      await fits("replay " + step);
    }
    console.log(
      "PASS",
      engine.name(),
      width,
      "3 assignments, 3 map layers, 3 camp scenes, both tables, 8 replay steps",
    );
    if (shots && [1366, 390].includes(width)) {
      for (const id of [
        "friends",
        "growth",
        "quorum",
        "clock",
        "tiles",
        "crossing",
        "watch",
        "route",
        "election",
        "latency",
      ])
        await screen(id, page.locator("figure." + id));
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
