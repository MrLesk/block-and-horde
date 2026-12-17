// Re-render the article illustrations with the real game art. Keep the
// resulting files in docs so ordinary builds and offline reading need no browser.
import { actorSheet } from "../build.mjs";
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
const dest = "docs/article/";
await mkdir(dest, { recursive: true });
const { outputFiles } = await build({
  define: await actorSheet(),
  entryPoints: ["scripts/article/scenes.mjs"],
  write: false,
  format: "iife",
  bundle: true,
  globalName: "illustrations",
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const jersey = await readFile(
    "node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2",
    "base64",
  );
  await page.addStyleTag({
    content: "@font-face{font-family:Jersey;src:url(data:font/woff2;base64," + jersey + ")}",
  });
  await page.addScriptTag({ content: outputFiles[0].text });
  const art = await readFile("assets/last-light.png", "base64");
  const images = await page.evaluate(async (art) => {
    await document.fonts.load("12px Jersey");
    const sky = new Image();
    sky.src = "data:image/png;base64," + art;
    await sky.decode();
    return illustrations.scenes(sky);
  }, art);
  for (const [file, url] of Object.entries(images))
    await writeFile(dest + file, Buffer.from(url.split(",")[1], "base64"));
  console.log("Rendered", Object.keys(images).length, "game illustrations");
} finally {
  await browser.close();
}
