// Check the offline report with real data or a freshly completed run.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const file = process.argv[2] || "docs/benchmarks/areas.html";
const shots = process.argv[3];
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1160, height: 900 }, offline: true });
p.setDefaultTimeout(5000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("request", (req) => {
  if (/^https?:/.test(req.url())) errors.push("Network request while offline");
});
async function screenshot(name) {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  await p.screenshot({ path: join(shots, name + ".png"), fullPage: true });
}
async function checkSize(width) {
  const clipped = await p.evaluate(() => {
    const list = [
      document.documentElement,
      ...document.querySelectorAll(
        ".case:not([hidden]) .table-wrap, .case:not([hidden]) th, .case:not([hidden]) td, nav button",
      ),
    ];
    return list.filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1).map((e) => e.tagName);
  });
  assert.deepEqual(clipped, [], "Horizontal overflow at " + width + "px in " + clipped.join(","));
}
try {
  await p.goto(pathToFileURL(resolve(file)).href);
  await p.evaluate(() => document.fonts.ready);
  await screenshot("desktop");
  const count = await p.locator("select option").count();
  assert.ok(count > 0);
  assert.equal(await p.locator("nav button").count(), count === 1 ? 0 : count);
  for (let i = 0; i < count; i++) {
    if (count > 1) {
      await p.locator("nav button").nth(i).click();
      assert.equal(await p.locator('nav [aria-pressed="true"]').count(), 1);
    }
    const selected = p.locator(".case:visible");
    assert.equal(await selected.count(), 1);
    assert.equal(await selected.getAttribute("id"), "case-" + i);
    assert.doesNotMatch(await selected.innerText(), /NaN|undefined|\b1 (pairs|extra simulations)\b/i);
    assert.match(await selected.innerText(), /Each guest sent [\d,]+(–[\d,]+)? inputs per run/);
    if (await selected.getByText("The lowest share of inputs", { exact: false }).count())
      assert.match(
        await selected.innerText(),
        /separate replies for any guest was [\d.]+%.*up to [\d,]+ per guest/,
      );
    if (count > 1)
      assert.equal(
        await p.locator("nav button").nth(i).locator("em").count(),
        await selected.locator("aside").count(),
      );
    await selected.getByRole("button", { name: "Show all pairs" }).click();
    assert.ok((await selected.locator(".runs:visible").count()) >= 5);
    await checkSize(1160);
    await selected.getByRole("button", { name: "Hide pairs" }).click();
    assert.equal(await selected.locator(".runs:visible").count(), 0);
    if (await selected.locator(".relay").count()) {
      const link = selected.locator(".relay summary");
      await link.click();
      const text = await selected.locator(".relay").innerText();
      assert.match(text, /TURN confirmed on [\d,]+ coordinator links/);
      assert.match(text, /Pair 1/);
      assert.doesNotMatch(text, /NaN|undefined|null/);
      await checkSize(1160);
      await link.click();
    }
    if (await selected.locator(".notes").count()) {
      const link = selected.locator(".areas summary");
      await link.click();
      assert.ok(await selected.locator(".areas p").first().isVisible());
      assert.doesNotMatch(await selected.locator(".areas").innerText(), /NaN|undefined/);
      await link.click();
    }
  }
  for (const width of [830, 752, 695, 560, 390, 320]) {
    await p.setViewportSize({ width, height: 844 });
    for (let i = 0; i < count; i++) {
      if (count > 1) {
        if (width > 750) await p.locator("nav button").nth(i).click();
        else await p.selectOption("select", String(i));
      }
      assert.equal(await p.locator(".case:visible").getAttribute("id"), "case-" + i);
      await checkSize(width);
    }
    if (width === 390) await screenshot("phone");
  }
  await p.getByText("How to read these results").click();
  assert.ok(await p.locator("details ul").isVisible());
  assert.deepEqual(errors, []);
  console.log("PASS offline benchmark report,", count, "comparisons, all pairs and seven viewport sizes");
} finally {
  await browser.close();
}
