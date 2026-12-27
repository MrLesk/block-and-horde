import { build } from "esbuild";
import { previewServer } from "./serve.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { actorSheet } from "../../scripts/build.mjs";
// Only the renderer differs. Both builds share the current game, scene generator, font and canvas.
const path = "tmp/sprites/roster/";
await mkdir(path, { recursive: true });
const ref = process.env.SPRITE_BASE || "16dbfe90ed760e13c92cd638b71b4d80427d2257";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const evidence = {
  base: git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}"),
  sheet: (await readFile("assets/actors.webp")).length,
};
// The historical renderer calls the current Uzi slot PULSE. Both are slot 1.
const current = git("show", evidence.base + ":src/render.ts").replace(/\bPULSE\b/g, "UZI");
const interactive = ["--build-only", "--serve"].includes(process.argv[2]);
const script = (
  await build({
    stdin: { contents: await readFile("test/sprites/cast-page.mjs", "utf8"), resolveDir: process.cwd() },
    plugins: [
      {
        name: "prior-renderer",
        setup(b) {
          b.onResolve({ filter: /^\.\/src\/baseline-render\.ts$/ }, () => ({
            path: process.cwd() + "/src/baseline-render.ts",
          }));
          b.onLoad({ filter: /\/src\/baseline-render\.ts$/ }, () => ({ contents: current, loader: "ts" }));
        },
      },
    ],
    define: { __TEST__: "false", __INTERACTIVE__: JSON.stringify(interactive), ...(await actorSheet()) },
    write: false,
    bundle: true,
    target: "es2022",
    minify: true,
  })
).outputFiles[0].text;
const font = await readFile(
  "node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2",
  "base64",
);
if (interactive) {
  const licenses = await Promise.all(
    ["LICENSE", "node_modules/@fontsource/jersey-10/LICENSE"].map((file) => readFile(file, "utf8")),
  );
  const html = (await readFile("test/sprites/device.html", "utf8"))
    .replace("FONT_DATA", font)
    .replace("/*SCRIPT*/", () => script.replaceAll("</script", "<\\/script"))
    .replace("LICENSES", () => licenses.join("\n").replaceAll("--", "=="));
  await writeFile(path + "index.html", html);
  console.log("Built " + path + "index.html");
  if (process.argv[2] === "--serve") {
    const host = process.env.HOST || "127.0.0.1";
    const server = previewServer(html);
    server.listen(Number(process.env.PORT || 5174), host, () => {
      console.log("Sprite test   http://" + host + ":" + server.address().port + "/");
    });
  }
} else await measure();

async function measure() {
  const server = previewServer(
    '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>@font-face{font-family:Jersey;src:url(data:font/woff2;base64,' +
      font +
      ")}body{margin:0;overflow:hidden}canvas{width:100%;image-rendering:pixelated}</style><canvas></canvas><script>" +
      script +
      "</script>",
  );
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const style = process.argv[2] || "pairs",
    reps = Number(process.argv[3] || 4);
  assert.ok(["pairs", "blocks"].includes(style) && Number.isSafeInteger(reps) && reps > 0);
  const reports = { evidence, style, reps, profiles: [], start: new Date() };
  console.log("Before / after. Draw p50 and p95 (ms), frame gap p95 (ms), gaps over 25 ms, worst gap (ms)");
  const save = () => writeFile(path + (process.env.RUN_ID || style) + ".json", JSON.stringify(reports));
  const stat = (xs, k, p) => {
    const a = xs.map((x) => x[k]).sort((a, b) => a - b);
    return Number(a[Math.ceil(p * a.length) - 1].toFixed(3));
  };
  try {
    for (const engine of style === "pairs" ? [chromium, webkit] : [webkit, chromium]) {
      if (process.env.BROWSER && engine.name() !== process.env.BROWSER) continue;
      const browser = await engine.launch(
        engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {},
      );
      try {
        for (const touch of style === "pairs" ? [false, true] : [true, false]) {
          if (process.env.VIEW && process.env.VIEW !== (touch ? "phone" : "desktop")) continue;
          const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 900 };
          const tab = await browser.newPage({
            viewport,
            hasTouch: touch,
            isMobile: touch,
            reducedMotion: "no-preference",
          });
          const errors = [];
          tab.on("pageerror", (e) => {
            errors.push(e.message);
            console.error(e.message);
          });
          await tab.goto("http://127.0.0.1:" + server.address().port);
          const verified = await tab.evaluate(() => check());
          console.log(
            engine.name(),
            browser.version(),
            viewport,
            verified.canvas,
            verified.checked.map((c) => c.maxDrawn),
          );
          assert.deepEqual(errors, []);
          assert.equal(verified.touch, touch);
          assert.equal(verified.frames, 96);
          assert.deepEqual(verified.canvas, touch ? [269, 582] : [548, 343]);
          const profile = { engine: engine.name(), version: browser.version(), ...verified, results: [] };
          reports.profiles.push(profile);
          for (const spec of style === "pairs" ? [0, 1, 2, 3] : [3, 2, 1, 0]) {
            if (process.env.CASES && !process.env.CASES.includes(String(spec))) continue;
            const result = await tab.evaluate((args) => run(args), {
              spec,
              reps,
              style,
              reverse: (Number(touch) + spec + Number(engine === webkit)) % 2,
            });
            const { record, scene } = result;
            assert.equal(record.length, 2 * reps * verified.frames);
            assert.deepEqual(errors, []);
            const stats = [0, 1].map((i) => {
              const xs = record.filter((x) => x.index === i);
              assert.equal(xs.length, verified.frames * reps);
              return [
                stat(xs, "cost", 0.5),
                stat(xs, "cost", 0.95),
                stat(xs, "gap", 0.95),
                xs.filter((x) => x.gap > 25).length,
                stat(xs, "gap", 1),
              ];
            });
            console.log(scene, JSON.stringify(stats));
            profile.results.push(result);
            await save();
          }
          await tab.close();
        }
      } finally {
        await browser.close();
      }
    }
    assert.ok(
      reports.profiles.length && reports.profiles.every((p) => p.results.length),
      "No samples for these filters",
    );
    reports.finished = new Date();
    await save();
  } finally {
    server.close();
  }
}
