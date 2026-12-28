// The art is original to each link. Set the type at the final export size so
// the mark, pixels and lettering stay sharp even in small chat previews.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { cardNames, logo } from "./build.mjs";

const font = await readFile(
  "node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2",
  "base64",
);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const name of process.argv.includes("--article") ? ["architecture"] : cardNames) {
    const art = await readFile("assets/share/art/" + name + ".webp", "base64");
    const type = {
      home: `<img class="logo" src="${logo()}">`,
      invite: "<strong>I NEED <b>BACKUP!</b></strong>",
      challenge: "<div>BEAT<br><b>MY WAVE!</b></div>",
      architecture: "<div>HOW<br><b>CO-OP</b><br>WORKS</div>",
      map: "<div>CODE<br><b>MAP</b></div>",
    };
    await page.setContent(`<!doctype html>
      <style>
        @font-face { font-family: Jersey; src: url(data:font/woff2;base64,${font}); }
        * { margin: 0; font-weight: normal; }
        body { background: #180d2c; color: #fff2ca; font: 162px/.72 Jersey; }
        .art { width: 100%; height: 100vh; display: block; object-fit: cover; }
        .logo { position: absolute; width: 308px; left: 446px; top: 24px; image-rendering: pixelated; }
        b { color: #ffcb45; text-shadow: 0 7px #c34a1f; }
        div, strong { position: absolute; text-shadow: 0 7px #aa5a50;
          filter: drop-shadow(0 6px #100d21) drop-shadow(0 -5px #100d21)
                  drop-shadow(5px 0 #100d21) drop-shadow(-5px 0 #100d21); }
        strong { bottom: 52px; left: 0; width: 100%; line-height: .65; text-align: center; font-size: 119px; }
        strong::before, strong::after {
          display: inline-block; content: ""; height: 24px; width: 96px; margin: 0 34px 20px;
          background: linear-gradient(#ffe283 0 30%, #ffad2e 30% 67%, #c34a1f 67%);
          clip-path: polygon(0 33%, 25% 33%, 25% 0, 100% 0, 100% 100%, 25% 100%, 25% 67%, 0 67%);
        }
        strong::after { transform: scaleX(-1); }
        div { left: 38px; top: 50%; transform-origin: left center; transform: translateY(-50%) scaleX(.8); }
        .challenge div { top: 33%; left: 0; width: 100%; font-size: 185px; text-align: center; transform: translateY(-50%); }
        .challenge b { font-size: 123px; }
        .architecture div { font-size: 136px; }
        .map div { font-size: 176px; }
        .map .art, .architecture .art { mask-image: linear-gradient(90deg, #0006 5%, black 47%); }
      </style>
      <body class="${name}"><img class="art" src="data:image/webp;base64,${art}">${type[name]}</body>`);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images, (img) => img.decode()));
    });
    const path = "assets/share/" + name + ".jpg";
    const bytes = await page.screenshot({ path, type: "jpeg", quality: 94 });
    assert.ok(bytes.length < 600_000, "Oversized preview " + path);
    console.log(path, Math.round(bytes.length / 1000), "kB");
  }
} finally {
  await browser.close();
}
