// Render the game's own title screen at link-preview size. The resulting JPEGs
// live in assets so building or deploying the game doesn't require a browser.
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { articlePage, bundle } from "./build.mjs";

await mkdir("assets/share", { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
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
  const capture = (name) =>
    page.screenshot({ path: "assets/share/" + name + ".jpg", type: "jpeg", quality: 90 });
  await capture("home");
  await page.evaluate(() => {
    const join = document.querySelector("[data-act=coop]");
    join.classList.replace("slate", "gold");
    join.lastChild.textContent = "Join my game";
    document.body.classList.add("invite");
  });
  await page.evaluate(() => document.fonts.ready);
  await capture("invite");

  await page.setContent(await articlePage());
  await page.addStyleTag({
    content: `
      nav a, .intro > p, .eyebrow, .story, .tail { display: none; }
      header { height: 282px; text-align: center; }
      nav { border: 0; justify-content: center; padding: 20px 0 9px; }
      .home { color: #9be6d6; font-size: 41px; }
      .intro { padding: 0; max-width: 1030px; }
      h1 { font-size: 103px; }
      .scene { padding: 0; overflow: hidden; border-top: 5px solid var(--gold); }
      .scene img { width: 140%; max-width: none; margin-left: -20%; height: 343px; border: 0; object-fit: cover; }
    `,
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.images[0].decode();
  });
  await capture("architecture");
} finally {
  await browser.close();
}
