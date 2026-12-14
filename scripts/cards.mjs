// Render the game's own title screen at link-preview size. The resulting JPEGs
// live in assets so building or deploying the game doesn't require a browser.
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { articlePage, bundle } from "./build.mjs";

await mkdir("assets/share", { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  const capture = (name) =>
    page.screenshot({ path: "assets/share/" + name + ".jpg", type: "jpeg", quality: 90 });
  if (!process.argv.includes("--article")) {
    await page.setContent(await bundle());
    await page.addStyleTag({
      content: `
      #utility, #embers, .main-actions, .story-link { display: none; }
      .home { left: 25%; top: 47%; width: 506px; gap: 22px; }
      .invite .home { top: 49%; }
      .invite .main-actions { display: flex; }
      .invite .main-actions > :not([data-act=coop]) { display: none; }
      .invite .button { font-size: 42px; height: 72px; }
    `,
    });
    await page.evaluate(() => document.fonts.ready);
    await capture("home");
    await page.evaluate(() => {
      const join = document.querySelector("[data-act=coop]");
      join.classList.replace("slate", "gold");
      join.lastChild.textContent = "Join my game";
      document.body.classList.add("invite");
    });
    await page.evaluate(() => document.fonts.ready);
    await capture("invite");
  }
  await page.setContent(await articlePage());
  await page.addStyleTag({
    content: `
      header nav, .intro > p, .kicker, .reading, footer, .map-notes, .switcher label { display:none }
      header { height:630px; padding:0 62px; display:grid; border:0 }
      .opening { padding:0; width:100%; gap:40px; grid-template-columns: 1.06fr 1fr }
      .wordmark { font-size: 49px; justify-content: flex-start; margin:0 0 42px; text-decoration:none; color:var(--mint) }
      .wordmark img { width:52px; }
      h1 { font-size:90px; margin:0 }
      .byline { font: 36px/1 Jersey,sans-serif; color:var(--gold); margin-top:42px }
      .map-drawing { border-width:5px; box-shadow:6px 8px #170f23 }
    `,
  });
  await page.evaluate(async () => {
    document.querySelector(".intro").prepend(document.querySelector(".wordmark"));
    document.querySelector(".byline").textContent = "1,378 zombies · 13 areas · One arena";
    await document.fonts.ready;
    await document.images[0].decode();
  });
  await capture("architecture");
} finally {
  await browser.close();
}
