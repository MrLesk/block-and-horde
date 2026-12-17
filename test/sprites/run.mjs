import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { previewServer } from "./serve.mjs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium, webkit } from "playwright";
import { PNG } from "pngjs";

import { license, revision } from "../../scripts/sprites/runtime.mjs";
const dir = "tmp/sprites/";
const { renderer, width, height, angles, cells } = await import("./colossus.mjs");
const { chargeFrame } = await import("./scene.mjs");
const { charge } = await import("../../src/charge.ts");
const { idx, COLS } = await import("../../src/grid.ts");

// All four directions must be locked before the rush, even in reduced-motion mode.
const at = idx(32, 24);
for (const [d, step] of [1, COLS, -1, -COLS].entries()) {
  const z = { x: 32, y: 24, from: at - 2, delay: charge.windup, charge: { phase: "windup" } };
  const target = at + step * 12;
  assert.deepEqual(chargeFrame(z, target, true), [4 * d, 0]);
  z.delay = 1;
  assert.deepEqual(chargeFrame(z, target, false), [4 * d, 1]);
  z.charge.phase = "rush";
  assert.deepEqual(chargeFrame(z, target, false), [4 * d, 2]);
}

const render = renderer();
const sheet = new PNG({ width: width * angles, height: height * Math.ceil(cells.length / angles) });
const hashes = new Set();
for (const [i, cell] of cells.entries()) {
  const pixels = render(...cell);
  if (!cell[2]) hashes.add(createHash("sha256").update(pixels).digest("hex"));
  const row = Math.floor(i / angles),
    col = i % angles;
  for (let y = 0; y < height; y++) {
    const line = pixels.subarray(y * width * 4, (y + 1) * width * 4);
    assert(!line[3] && !line.at(-1), "Frame touches side edge");
    if (!y || y === height - 1) assert(!line.some(Boolean), "Frame touches top or bottom");
    sheet.data.set(line, 4 * ((row * height + y) * sheet.width + col * width));
  }
}
assert.equal(hashes.size, cells.length / 2);
const png = PNG.sync.write(sheet, { filterType: 0, deflateStrategy: 0 });
await writeFile(dir + "colossus.png", png);
const { outputFiles } = await build({
  entryPoints: ["test/sprites/page.mjs"],
  bundle: true,
  minify: true,
  write: false,
  target: "es2022",
  define: { __TEST__: "true", __ATLAS__: JSON.stringify("data:image/png;base64," + png.toString("base64")) },
});
const font = "node_modules/@fontsource/jersey-10/";
const fontLicense = await readFile(font + "LICENSE", "utf8");
const template = (await readFile("test/sprites/index.html", "utf8"))
  .replace("FONT_DATA", await readFile(font + "files/jersey-10-latin-400-normal.woff2", "base64"))
  .replace("ASSET_KIB", (png.length / 1024).toFixed(1))
  .replace("PIXEL_KIB", String(sheet.data.length / 1024))
  .replace("/*SCRIPT*/", () => outputFiles[0].text.replaceAll("</script", "<\\/script"))
  .replace("LICENSES", () => license + "\n" + fontLicense);
function page(reports) {
  return template.replace("/*REPORTS*/", () => JSON.stringify(reports).replaceAll("<", "\\u003c"));
}
const reports = [];
const file = dir + "index.html";

// Exercise the real preview controls and compare composited arenas, including
// the charge lane, other players and depth ordering. Keep readback off the game canvas.
async function compareArenas(tab) {
  await tab.evaluate(() => {
    const canvas = document.querySelector("#arena canvas");
    const { width, height } = canvas;
    const copy = document.createElement("canvas");
    copy.width = width;
    copy.height = height;
    const c = copy.getContext("2d", { willReadFrequently: true });
    const scrub = document.getElementById("scrub");
    function snapshot(mode) {
      document.getElementById("mode").children[mode].click();
      c.drawImage(canvas, 0, 0);
      return c.getImageData(0, 0, width, height).data;
    }
    for (const btn of document.querySelectorAll("#direction button")) {
      btn.click();
      for (const frame of [12, 40, 60, 74]) {
        scrub.value = frame;
        scrub.dispatchEvent(new Event("input"));
        const png = snapshot(1),
          live = snapshot(2);
        if (png.some((v, i) => v !== live[i]))
          throw Error("Arena mismatch at " + btn.textContent + " " + frame);
        if (frame === 40) {
          const current = snapshot(0);
          if (!png.some((v, i) => v !== current[i])) throw Error("Sprite substitution missing");
        }
      }
    }
    // A later draw must not change a boss already painted into the scene.
    const scenes = document.getElementById("scene").children;
    for (const btn of Array.from(scenes).slice(1)) {
      btn.click();
      const png = snapshot(1),
        live = snapshot(2);
      if (png.some((v, i) => v !== live[i])) throw Error("Arena mismatch in " + btn.textContent);
    }
    scenes[0].click();
    document.getElementById("direction").firstElementChild.click();
    scrub.value = 40;
    scrub.dispatchEvent(new Event("input"));
    document.getElementById("mode").children[1].click();
  });
}

const preview = page([]);
const serve = process.argv.includes("--serve");
if (serve) {
  const host = process.env.HOST || "127.0.0.1";
  const server = previewServer(preview);
  server.listen(Number(process.env.PORT || 5174), host, () => {
    console.log("Colossus benchmark   http://" + host + ":" + server.address().port + "/");
  });
} else if (process.argv.includes("--build-only")) {
  await writeFile(file, preview);
  console.log("Built", resolve(file), "with", png.length, "bytes of PNG");
} else {
  const server = previewServer(preview);
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const engines = { chromium, webkit };
  try {
    for (const name of (process.env.BROWSER || "chromium").split(",")) {
      const engine = engines[name];
      if (!engine) throw Error("Set BROWSER to chromium, webkit or chromium,webkit");
      const browser = await engine.launch(
        engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {},
      );
      try {
        for (const [width, height, phone] of [
          [1440, 900, false],
          [390, 844, true],
        ]) {
          const label =
            (name === "webkit" ? "WebKit" : "Chromium") + (phone ? " · Phone layout" : " · Desktop");
          const tab = await browser.newPage({
            viewport: { width, height },
            hasTouch: phone,
            isMobile: phone,
            reducedMotion: "no-preference",
          });
          const errors = [];
          tab.on("pageerror", (e) => errors.push(e.message));
          await tab.goto("http://127.0.0.1:" + server.address().port);
          await tab.evaluate(() => window.lab.ready);
          await compareArenas(tab);
          assert.deepEqual(errors, []);
          await tab.screenshot({ path: dir + name + "-" + width + ".png", fullPage: true });
          console.log(label, browser.version(), "running…");
          const result = await tab.evaluate((full) => window.lab.run(full), process.argv.includes("--full"));
          assert.deepEqual(errors, []);
          assert(result, "Benchmark interrupted");
          assert.equal(result.decodedFrames, cells.length);
          for (const s of result.results) {
            assert.equal(s.drawnPerFrame, s.giants);
            for (const r of s.rows) assert(r.frames > 0 && r.gap95 > 0 && Number.isFinite(r.p95));
          }
          reports.push({ label, cpu: cpus()[0]?.model, version: browser.version(), ...result });
          console.table(
            result.results.flatMap((s) =>
              s.rows.map(({ mode, median, p95, gap95, late, frames }) => ({
                scene: s.title,
                mode,
                median: median.toFixed(3),
                p95: p95.toFixed(3),
                gap95: gap95.toFixed(2),
                late,
                frames,
              })),
            ),
          );
          await tab.close();
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
  await writeFile(dir + "report.json", JSON.stringify({ revision, pngBytes: png.length, reports }, null, 2));
  const summaries = reports.map(({ results, ...rest }) => ({
    ...rest,
    results: results.map(({ trials, ...summary }) => summary),
  }));
  await writeFile(file, page(summaries));
  console.log("Open", resolve(file), "for the replay and timing tables");
}
