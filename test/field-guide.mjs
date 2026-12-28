import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import { icon } from "../src/art.ts";
import { charge } from "../src/charge.ts";
import { HZ, equipment, variants, BARRICADE, FORTIFIED, SPIKES, BLAST_WALL, SNARE, TURRET } from "../src/game.ts";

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
async function open(address, touch = false, beforeLoad) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    isMobile: touch && engine !== firefox,
    hasTouch: touch,
    reducedMotion: touch ? "reduce" : "no-preference",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("websocket", () => errors.push("The guide started a multiplayer connection"));
  page.setDefaultTimeout(7500);
  if (beforeLoad) await page.addInitScript(beforeLoad);
  await page.goto(address);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

// Each direction has two walking frames. The original art has four frames total.
const waitForStrip = (page, frames) =>
  page.waitForFunction((n) => {
    const preview = document.querySelector(".specimen canvas");
    const thumb = document.querySelector("#field [aria-pressed=true] canvas");
    return thumb && preview && preview.width === thumb.width * n;
  }, frames);

const rate = (ticks) => String(Math.round((HZ * 100) / ticks) / 100);
function numbers(item) {
  if ("bite" in item)
    return [item.hp, item.bite, rate(item.stepTicks / (item.name === "Colossus" ? 2 : 1)), item.drop + "%"];
  if ("hp" in item) return [item.hp, item.capacity, item.icon === "turret" ? "Crate" : "+" + item.refill, "fuse" in item || item.icon === "snare" ? "—" : 1];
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
  // On the hosted page the first click can precede the game download.
  await page.waitForSelector("#field");
  assert.equal(new URL(page.url()).hash, "#guide");
  assert.match(await page.title(), /Field Guide/);
  assert.equal(await page.textContent(preview), "Walker");
  await waitForStrip(page, 32);
  const sprites = new Set();
  for (const [tab, items] of Object.entries({
    zombies: [...variants].sort((a, b) => a.wave - b.wave),
    weapons: equipment.filter((item) => !("hp" in item)),
    defenses: [BARRICADE, FORTIFIED, SPIKES, BLAST_WALL, SNARE, TURRET].map((slot) => equipment[slot]),
  })) {
    await page.click(section(tab));
    if (tab === "weapons") {
      assert.equal(await page.locator("#field thead th").nth(3).textContent(), "Max");
      assert.match(await page.textContent("#field .field-note"), /crates and wave refills stop/i);
    }
    if (tab === "defenses") {
      assert.equal(await page.textContent(section(tab)), "Buildings");
      assert.deepEqual(await page.locator("#field .build-heading").allTextContents(), [
        "Defensive",
        "Traps",
        "Offensive",
      ]);
      await page.locator('[data-entry="fortified-wall"]').press("ArrowDown");
      assert.equal(await page.textContent(preview), "Spike wall", "arrow keys skip category headers");
      assert.match(await page.textContent("#field .field-note"), /refill.*wave.*gold crate/i);
      assert.deepEqual(await page.locator("#field thead th").allTextContents(), [
        "Building",
        "HP",
        "Max",
        "Refill",
        "Repair",
      ]);
    }
    const rows = page.locator("#field tbody tr:has([data-entry])");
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
          /charges up to 12 tiles in 8 directions.*flings.*two fortified rows.*2× damage/i,
        );
      }
      if ("icon" in item) {
        if (item.icon === "barricade")
          assert.match(await page.textContent(".caption p"), /shots go over walls.*friendly fire on/i);
        if (item.icon === "fortified") assert.match(await page.textContent(".caption p"), /Colossus/);
        if (item.icon === "flamethrower") assert.match(await page.textContent(".caption span"), /Narrow cone, 8 tiles/);
        if (item.icon === "launcher") {
          assert.match(await page.textContent(".caption span"), /M32.*6-round drum/);
          assert.match(await page.textContent(".caption p"), /over cover.*4 tiles/);
        }
        if (item.icon === "sniper") assert.match(await page.textContent(".caption span"), /8 in a line/);
        if (item.icon === "snare") {
          assert.match(await page.textContent(".caption span"), /one zombie for 30 seconds/);
          assert.match(await page.textContent(".caption p"), /shoot.*Killing it breaks the snare/);
        }
        if (item.icon === "turret") {
          assert.match(await page.textContent(".caption span"), /1 damage · 2 shots\/s · 8 tiles/);
          assert.match(
            await page.textContent(".caption p"),
            /only found in gold crates.*nearest visible zombie.*closer than any player.*behind a barricade/i,
          );
        }
        const art = await page.evaluate((markup) => {
          const template = document.createElement("template");
          template.innerHTML = markup;
          return template.content.firstElementChild.innerHTML;
        }, icon(item.icon));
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
            views: new Set(Array.from({ length: 16 }, (_, i) => pixels(ctx, 2 * i * thumb.width))).size,
            same: first === pixels(thumb.getContext("2d"), 0),
            moves: first !== pixels(ctx, thumb.width) && getComputedStyle(canvas).animationName !== "none",
          };
        });
        assert.ok(frames.moves && frames.same, item.name);
        assert.equal(frames.views, 16, item.name);
        sprites.add(frames.image);
        assert.ok((await page.textContent(".caption span")).startsWith(item.force + " "));
      }
    }
  }
  assert.equal(sprites.size, variants.length);
  await page.waitForURL(/#guide\/defenses\/turret$/);
  const address = page.url();
  await page.goBack();
  await page.waitForSelector("#home");
  assert.equal(await page.title(), title);
  assert.equal(await page.locator(guide + ":focus").count(), 1);
  await page.goForward();
  await page.waitForSelector(preview);
  assert.equal(await page.textContent(preview), "Turret");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.textContent(preview), "Pistol");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.textContent(preview), "Uzi");
  assert.match(await page.textContent(".caption span"), /submachine gun/i);
  assert.equal(await page.locator(".specimen .icon.uzi").count(), 1);
  await page.waitForURL(/#guide\/weapons\/uzi$/);
  // Hold a key past WebKit's history update limit, then close during another burst.
  await page.evaluate((count) => {
    for (let i = 0; i < count; i++) {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", repeat: true }));
    }
  }, 20 * (await page.locator("#field tbody tr").count()) + 2);
  assert.equal(await page.textContent(preview), "Shotgun");
  await page.waitForURL(/#guide\/weapons\/shotgun$/);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#home");
  assert.equal(await page.locator("#field").count(), 0);
  await page.click("[data-act=solo]");
  await page.waitForSelector("#hud.opening");
  assert.match(new URL(page.url()).hash, /^#match=[A-Z2-9]{12}$/);
  await page.close();

  // Previously shared links should open the renamed weapon and give players its current link.
  const oldLink = await open(site + "#guide/weapons/pulse", true);
  assert.equal(await oldLink.textContent(preview), "Uzi");
  assert.equal(new URL(oldLink.url()).hash, "#guide/weapons/uzi");
  await oldLink.close();

  const phone = await open(address, true);
  assert.equal(await phone.textContent(preview), "Turret");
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

  // The boss is a guide preview, independent of the wave roster and a real match.
  const boss = await open(site + "#guide/zombies/leviathan", true);
  assert.equal(await boss.textContent(".boss-info h3"), "Leviathan");
  await boss.tap(".boss-compare");
  assert.equal(await boss.getAttribute(".boss-compare", "aria-pressed"), "true");
  assert.deepEqual(await boss.locator(".boss-sizes span").allTextContents(), ["You", "Colossus", "Leviathan"]);
  await boss.tap(".boss-back");
  await boss.waitForURL(/#guide\/zombies\/walker$/);
  await boss.click('[data-entry="colossus"]');
  await boss.click(".boss-link");
  await boss.waitForURL(/#guide\/zombies\/leviathan$/);
  for (const [width, height] of [[320, 568], [568, 320], [390, 844], [844, 390], [1280, 720]]) {
    await boss.setViewportSize({ width, height });
    const visible = await boss.evaluate(() => {
      const bounds = document.querySelector(".leviathan").getBoundingClientRect();
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
      return rect(".watch-devour").bottom <= bounds.bottom + 1 &&
        rect(".boss-back").bottom <= rect(".boss-info h3").top &&
        rect(".boss-back").bottom <= rect(".boss-art").top + 2 &&
        [...document.querySelectorAll(".boss-info, .boss-stats, .boss-info button")].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        );
    });
    assert.ok(visible, "Leviathan at " + width + "x" + height);
  }
  await boss.clock.install({ time: new Date("2030-01-01T10:00:00Z") });
  await boss.clock.pauseAt(new Date("2030-01-01T10:00:03Z"));
  const phase = () => boss.textContent(".devour-status strong");
  await boss.click(".watch-devour");
  assert.equal(await phase(), "Wave 15");
  await boss.clock.fastForward(2500);
  assert.equal(await phase(), "Devour");
  await boss.keyboard.press("Enter");
  await boss.clock.fastForward(4000);
  assert.equal(await phase(), "Devour", "paused during warning");
  await boss.keyboard.press("Enter");
  await boss.clock.fastForward(1800);
  assert.equal(await phase(), "Feeding");
  assert.match(await boss.textContent(".devour-status span"), /2×/);
  await boss.clock.fastForward(4200);
  assert.equal(await phase(), "Preview complete");
  assert.match(await boss.textContent(":focus"), /Replay/);
  await boss.click(".devour-actions .gold");
  await boss.clock.fastForward(8200);
  assert.equal(await phase(), "Stunned");
  await boss.clock.fastForward(1500);
  assert.equal(await phase(), "Dive");
  await boss.click(".devour-actions button:nth-child(2)");
  assert.equal(await phase(), "Wave 15");
  await boss.click(".boss-back");
  await boss.click(".boss-back");
  assert.equal(await boss.textContent(preview), "Colossus");
  await boss.close();

  // Open the guide during image decode. Changing rows must not let an old
  // completion replace the selected monster, even if bitmap creation fails.
  const late = await open(site + "#guide", false, () => {
    const decode = HTMLImageElement.prototype.decode;
    const waiting = new Promise((resolve) => (window.finishArt = resolve));
    HTMLImageElement.prototype.decode = async function () {
      if (this.src.startsWith("data:image/webp")) await waiting;
      return decode.call(this);
    };
    window.createImageBitmap = async () => {
      throw Error("Bitmap unavailable");
    };
  });
  await waitForStrip(late, 4);
  await late.click('[data-entry="colossus"]');
  await late.evaluate(() => window.finishArt());
  await waitForStrip(late, 32);
  assert.equal(await late.textContent(preview), "Colossus");
  await late.close();

  const fallback = await open(site + "#guide", false, () => {
    HTMLImageElement.prototype.decode = async () => {
      throw Error("WebP unavailable");
    };
  });
  await waitForStrip(fallback, 4);
  await fallback.click(close);
  await fallback.click("[data-act=solo]");
  await fallback.waitForSelector("#hud.opening");
  await fallback.close();
  assert.deepEqual(errors, []);
  console.log(
    engine.name(),
    "passed guide stats, art, links, keyboard, touch, reduced motion and return to play",
  );
} finally {
  await browser.close();
}
