import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright";

const url = process.argv[2] || pathToFileURL(resolve("dist/index.html")).href;
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Read actual samples from each output in the test browser. No game hooks needed.
  await page.addInitScript(() => {
    const meters = [],
      connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (target !== this.context.destination) return connect.call(this, target, ...args);
      const meter = this.context.createAnalyser();
      meter.fftSize = 2048;
      meters.push(meter);
      connect.call(this, meter);
      return connect.call(meter, target);
    };
    window.levels = () =>
      meters.map((meter) => {
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        return Math.max(...data.map(Math.abs));
      });
  });
  const tap = (selector) => page.locator(selector).tap();
  const status = async (id, on) =>
    assert.equal(await page.locator("#" + id).getAttribute("aria-pressed"), String(on));
  const playing = () =>
    page.waitForFunction(() =>
      window
        .levels()
        .slice(1)
        .some((n) => n > 0.008),
    );
  const silent = async () => {
    await page.waitForTimeout(240);
    const peaks = await page.evaluate(() => window.levels().slice(1));
    assert.ok(
      peaks.every((n) => n < 0.0001),
      "music still playing " + peaks,
    );
  };
  await page.goto(url);
  await status("audio", true);
  await status("music", true);
  await tap("[data-act=solo]");
  await playing();
  await tap("#music");
  await status("music", false);
  await status("audio", true);
  await silent();
  await pickTool(page, 1);
  await page.waitForFunction(() => window.levels()[0] > 0.003);
  await silent();
  await page.reload();
  await status("music", false);
  await status("audio", true);
  await tap("#audio");
  // A refresh stays in the match. Return to the menu explicitly to
  // exercise the next run with the saved settings.
  await tap("#pause");
  await tap('[data-act="home"]');
  await tap("[data-act=solo]");
  await silent();
  await tap("#music");
  await playing();
  await status("audio", false);
  await status("music", true);
  await pickTool(page, 1);
  assert.equal(await page.evaluate(() => window.levels()[0]), 0);
  await tap("#pause");
  await silent();
  await tap('.mix [data-act="music"]');
  await status("music", false);
  await tap('.mix [data-act="music"]');
  await silent();
  await tap("[data-act=resume]");
  await playing();
  await page.reload();
  await status("music", true);
  await status("audio", false);
  await page.evaluate(() => localStorage.removeItem("bh-music-mute"));
  await page.reload();
  await status("audio", false);
  await status("music", false);
  await tap("#audio");
  await page.reload();
  await status("audio", true);
  await status("music", false);
  assert.deepEqual(errors, []);
  console.log(
    engine.name(),
    "PASS music and effects output, independent mute, pause, resume, saved settings and prior mute",
  );
} finally {
  await browser.close();
}
