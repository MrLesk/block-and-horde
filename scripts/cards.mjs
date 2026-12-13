// Render the game's own title screen at link-preview size. The resulting JPEGs
// live in assets so building or deploying the game doesn't require a browser.
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { bundle } from "./build.mjs";

await mkdir("assets/share", { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(await bundle());
  await page.addStyleTag({
    content: `
      #utility, #embers, .main-actions { display: none; }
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
} finally {
  await browser.close();
}
