import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import { charge } from "../src/charge.ts";
import { HZ, equipment, variants } from "../src/game.ts";

const site = process.argv[2] || pathToFileURL("dist/index.html").href;
const engine = { chromium, webkit, firefox }[process.env.BROWSER || "chromium"];
const browser = await engine.launch({
  executablePath:
    engine === webkit ? process.env.WEBKIT_PATH : engine === firefox ? process.env.FIREFOX_PATH : undefined,
});
const errors = [];
const guide = '[data-act="field"]';
const close = '[data-act="field-close"]';
const section = (name) => '[data-section="' + name + '"]';
const selected = "#field [aria-pressed=true]";
const preview = ".caption h3";
async function open(address, touch = false) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    isMobile: touch && engine !== firefox,
    hasTouch: touch,
    reducedMotion: touch ? "reduce" : "no-preference",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", () => errors.push("The guide started a multiplayer connection"));
  page.setDefaultTimeout(7500);
  await page.goto(address);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const rate = (ticks) => String(Math.round((HZ * 100) / ticks) / 100);
function numbers(item) {
  if ("bite" in item)
    return [item.hp, item.bite, rate(item.stepTicks / (item.name === "Colossus" ? 2 : 1)), item.drop + "%"];
  if ("cost" in item) return [item.cost, item.hp, item.repair ? "+" + item.repair : "—", item.salvage];
  return [
    "spread" in item ? item.damage + "×" + (item.spread.length + 1) : item.damage,
    "manual" in item ? rate(item.manual) : "—",
    "stock" in item ? item.capacity : "∞",
    "stock" in item ? "+" + item.refill : "—",
  ];
}

try {
  const page = await open(site);
  const title = await page.title();
  await page.click(guide);
  assert.equal(new URL(page.url()).hash, "#guide");
  assert.match(await page.title(), /Field Guide/);
  assert.equal(await page.textContent(preview), "Walker");
  const sprites = new Set();
  for (const [tab, items] of Object.entries({
    zombies: [...variants].sort((a, b) => a.wave - b.wave),
    weapons: equipment.filter((item) => !("cost" in item)),
    defenses: equipment.filter((item) => "cost" in item),
  })) {
    await page.click(section(tab));
    const rows = page.locator("#field tbody tr");
    assert.equal(await rows.count(), items.length);
    for (const [i, item] of items.entries()) {
      const row = rows.nth(i);
      assert.deepEqual(await row.locator("td").allTextContents(), numbers(item).map(String), item.name);
      const when =
        "wave" in item ? "Wave " + item.wave : item.after ? "Clear wave " + item.after : "At start";
      assert.equal(await row.locator("small").textContent(), when);
      // The entire row should be selectable, even over a numeric cell.
      await row.locator("td").last().click();
      assert.equal(await page.textContent(preview), item.name);
      assert.equal(
        await page.getAttribute(selected, "data-entry"),
        item.name.toLowerCase().replaceAll(" ", "-"),
      );
      if (item.name === "Lasher") assert.match(await page.textContent(".caption p"), /one row.*two rows/i);
      if (item.name === "Bloater")
        assert.match(
          await page.textContent(".caption p"),
          /30 damage to you and 3 to zombies within 3 tiles/i,
        );
      if (item.name === "Colossus") {
        assert.match(await page.textContent(".caption span"), new RegExp(charge.damage + " charge"));
        assert.match(
          await page.textContent(".caption p"),
          /charges 12 tiles.*flings.*two fortified rows.*2× damage/i,
        );
      }
      if ("icon" in item) {
        if (item.icon === "barricade")
          assert.match(await page.textContent(".caption p"), /shots go over walls.*friendly fire on/i);
        if (item.icon === "fortified") assert.match(await page.textContent(".caption p"), /Colossus/);
        const art = await page.locator("#slots svg." + item.icon).innerHTML();
        assert.equal(await page.locator(".specimen svg").innerHTML(), art);
        assert.equal(await row.locator(".mini svg").innerHTML(), art);
      } else {
        const frames = await page.locator(".specimen canvas").evaluate((canvas) => {
          const ctx = canvas.getContext("2d");
          const thumb = document.querySelector("[aria-pressed=true] canvas");
          const pixels = (c, x) => c.getImageData(x, 0, thumb.width, thumb.height).data.join(",");
          const first = pixels(ctx, 0);
          return {
            image: thumb.toDataURL(),
            same: first === pixels(thumb.getContext("2d"), 0),
            moves: first !== pixels(ctx, thumb.width) && getComputedStyle(canvas).animationName !== "none",
          };
        });
        assert.ok(frames.moves && frames.same, item.name);
        sprites.add(frames.image);
        assert.ok((await page.textContent(".caption span")).startsWith(item.force + " "));
      }
    }
  }
  assert.equal(sprites.size, variants.length);
  await page.waitForURL(/#guide\/defenses\/blast-wall$/);
  const address = page.url();
  await page.goBack();
  await page.waitForSelector("#home");
  assert.equal(await page.title(), title);
  assert.equal(await page.locator(guide + ":focus").count(), 1);
  await page.goForward();
  await page.waitForSelector(preview);
  assert.equal(await page.textContent(preview), "Blast wall");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.textContent(preview), "Pistol");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.textContent(preview), "Pulse");
  // Hold a key past WebKit's history update limit, then close during another burst.
  await page.evaluate(() => {
    for (let i = 0; i < 128; i++) {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", repeat: true }));
    }
  });
  assert.equal(await page.textContent(preview), "Shotgun");
  await page.waitForURL(/#guide\/weapons\/shotgun$/);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#home");
  assert.equal(await page.locator("#field").count(), 0);
  await page.click("[data-act=solo]");
  await page.waitForSelector("#hud.opening");
  assert.equal(new URL(page.url()).hash, "");
  await page.close();

  const phone = await open(address, true);
  assert.equal(await phone.textContent(preview), "Blast wall");
  await phone.tap(close);
  await phone.waitForSelector("#home");
  assert.equal(new URL(phone.url()).hash, "");
  await phone.tap(guide);
  assert.equal(
    await phone.locator(".specimen canvas").evaluate((c) => getComputedStyle(c).animationName),
    "none",
  );
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 568],
    [568, 320],
    [768, 1024],
  ]) {
    await phone.setViewportSize({ width, height });
    for (const tab of ["zombies", "weapons", "defenses"]) {
      await phone.tap(section(tab));
      const last = phone.locator("[data-entry]").last();
      await last.tap();
      assert.equal(await last.getAttribute("aria-pressed"), "true");
      assert.ok(
        await phone.evaluate(() => {
          const inside = (el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.height > 0 &&
              r.top >= 0 &&
              r.bottom <= innerHeight &&
              r.left >= 0 &&
              r.right <= innerWidth
            );
          };
          return (
            [
              ...document.querySelectorAll(
                "#panel, .specimen, .caption, [data-section], [data-act=field-close], #field [aria-pressed=true]",
              ),
            ].every(inside) &&
            [...document.querySelectorAll("#field,.comparison,#field th,#field td")].every(
              (el) => el.scrollWidth <= el.clientWidth + 1,
            )
          );
        }),
        tab + " " + width + "x" + height,
      );
    }
  }
  await phone.tap(close);
  await phone.waitForSelector("#home");
  await phone.close();
  assert.deepEqual(errors, []);
  console.log(
    engine.name(),
    "passed guide stats, art, links, keyboard, touch, reduced motion and return to play",
  );
} finally {
  await browser.close();
}
