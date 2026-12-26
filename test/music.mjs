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
      gains = [],
      connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (target !== this.context.destination) return connect.call(this, target, ...args);
      const meter = this.context.createAnalyser();
      meter.fftSize = 2048;
      meters.push(meter);
      gains.push(this.gain);
      connect.call(this, meter);
      return connect.call(meter, target);
    };
    window.gains = () => [gains[0]?.value, gains.at(-1)?.value];
    window.levels = () =>
      meters.map((meter) => {
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        return Math.max(...data.map(Math.abs));
      });
  });
  const tap = (selector) => page.locator(selector).tap();
  const music = page.getByRole("slider", { name: "Music volume" });
  const effects = page.getByRole("slider", { name: "Sound effects volume" });
  // Check the output gains since note and effect peaks vary during playback.
  const mix = (fx, song) =>
    page.waitForFunction(
      (expected) => window.gains().every((gain, i) => Math.abs(gain - expected[i]) < 0.001),
      [0.42 * fx, 0.19 * song],
    );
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
  await tap("#volume");
  await playing();
  await mix(1, 1);
  await effects.press("Home");
  await mix(0, 1);
  await status("audio", true);
  await music.fill("0");
  await silent();
  await status("music", true);
  await effects.fill("40");
  await page.waitForFunction(() => window.levels()[0] > 0.003);
  await mix(0.4, 0);
  await music.fill("65");
  await playing();
  await mix(0.4, 0.65);
  await page.getByRole("button", { name: "Done" }).tap();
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
  assert.equal(await music.inputValue(), "65");
  assert.equal(await effects.inputValue(), "40");
  await effects.fill("75");
  await status("audio", false);
  await tap('.mix [data-act="music"]');
  await status("music", false);
  await music.fill("50");
  await status("music", false);
  await tap('.mix [data-act="music"]');
  await silent();
  await tap("[data-act=resume]");
  await playing();
  await mix(0, 0.5);
  await tap("#audio");
  await mix(0.75, 0.5);
  await tap("#audio");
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
    "PASS music and effects output, independent volume and mute, pause, resume, saved settings and prior mute",
  );
} finally {
  await browser.close();
}
