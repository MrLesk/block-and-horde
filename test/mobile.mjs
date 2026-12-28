import assert from "node:assert/strict";
import { pickTool } from "./pick-tool.mjs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright";
import { BARRICADE, equipment } from "../src/game.ts";
import { checkTouchActions } from "./touch-actions.mjs";

const url = process.argv[2] || pathToFileURL(resolve("dist/index.html")).href;
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await engine.launch(engine === webkit ? { executablePath: process.env.WEBKIT_PATH } : {});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  const tap = (selector) => page.locator(selector).first().tap();
  const scale = () => page.evaluate(() => visualViewport.scale);
  const gesture = (selector, type, count = 0) =>
    page
      .locator(selector)
      .first()
      .evaluate(
        (element, { type, count }) => {
          const event = new Event(type, { bubbles: true, cancelable: true });
          if (type === "touchmove") Object.defineProperty(event, "touches", { value: Array(count) });
          element.dispatchEvent(event);
          return event.defaultPrevented;
        },
        { type, count },
      );
  const action = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).touchAction);
  assert.equal(await scale(), 1);
  assert.equal(await gesture("#cover", "gesturestart"), false);
  assert.equal(await gesture("#cover", "gesturechange"), false);
  assert.equal(await gesture("#cover", "gestureend"), false);
  assert.equal(await gesture("#cover", "touchmove", 2), false);
  assert.equal(await gesture("#cover", "dblclick"), false);
  await tap("[data-act=coop]");
  for (const event of ["contextmenu", "selectstart", "copy"]) {
    assert.equal(await gesture("#player-name", event), false);
    assert.equal(await gesture("#join-code", event), false);
  }
  await tap("#player-name");
  assert.ok(
    await page
      .locator("#player-name")
      .evaluate((input) => parseFloat(getComputedStyle(input).fontSize) >= 16),
  );
  await page.keyboard.type("Fox 2");
  await page.dispatchEvent("#player-name", "keydown", { key: "Escape", isComposing: true });
  assert.ok(await page.locator("#player-name:focus").count());
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#player-name").inputValue(), "Fox 2");
  assert.equal(await scale(), 1);
  assert.equal(await gesture("#join-code", "dblclick"), false);
  await tap("#join-code");
  assert.ok(
    await page.locator("#join-code").evaluate((input) => parseFloat(getComputedStyle(input).fontSize) >= 16),
  );
  await page.keyboard.type("ABCD23");
  assert.equal(await page.locator("#join-code").inputValue(), "ABCD23");
  assert.equal(await scale(), 1);
  await tap("[data-act=home]");
  await tap("[data-act=help]");
  assert.match(await page.locator("#panel").textContent(), /Drag the right stick/);
  assert.doesNotMatch(await page.locator("#panel").textContent(), /auto-fire|nearest/i);
  assert.equal(await action("#overlay"), "pan-y pinch-zoom");
  assert.equal(await gesture("#panel", "touchmove", 1), false);
  assert.equal(await gesture("#panel", "touchmove", 2), false);
  const cdp = engine === chromium ? await page.context().newCDPSession(page) : null;
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const pinch = async () => {
    await touch("touchStart", { id: 1, x: 165, y: 420 }, { id: 2, x: 225, y: 420 });
    for (let i = 1; i <= 8; i++)
      await touch("touchMove", { id: 1, x: 165 - 14 * i, y: 420 }, { id: 2, x: 225 + 14 * i, y: 420 });
    await touch("touchEnd");
  };
  if (cdp) {
    await pinch();
    await page.waitForFunction(() => visualViewport.scale > 1);
    await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
    await page.waitForFunction(() => visualViewport.scale === 1);
    await page.setViewportSize({ width: 844, height: 390 });
    const p = { id: 1, x: 420, y: 290 };
    await touch("touchStart", p);
    for (let i = 1; i <= 8; i++) await touch("touchMove", { ...p, y: p.y - i * 24 });
    await touch("touchEnd");
    await page.waitForFunction(() => document.querySelector("#overlay").scrollTop > 0);
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await tap("[data-act=back]");
  await tap("[data-act=solo]");
  await page.locator("#notice").getByText("Build barricades!").waitFor();
  assert.equal(await page.locator("#number").textContent(), "Wave 01");
  assert.ok(await page.locator("#skip").isHidden());
  for (const target of [
    "#arena",
    "#stick",
    "#attack",
    "#action-groups button",
    "#picker",
    "#item",
    "#number",
    "#pause",
  ]) {
    assert.equal(await action(target), "none");
    const selectable = await page
      .locator(target)
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el);
        return style.webkitUserSelect || style.userSelect;
      });
    assert.equal(selectable, "none", target);
    for (const type of ["contextmenu", "selectstart", "dragstart", "copy"]) {
      assert.equal(await gesture(target, type), true, type + " on " + target);
    }
  }
  const center = async (sel) => {
    const b = await page.locator(sel).boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  if (cdp) {
    const label = { ...(await center("#item")), id: 1 };
    await touch("touchStart", label);
    await page.waitForTimeout(720);
    await touch("touchMove", { ...label, x: label.x - 25 });
    await touch("touchEnd");
    assert.equal(await page.evaluate(() => getSelection().toString()), "");
  }
  await tap("button[data-group=Build]");
  await page.touchscreen.tap(195, 380);
  await page.waitForFunction(
    (n) => document.getElementById("amount").textContent === n,
    equipment[BARRICADE].capacity - 1 + " left",
  );
  await tap("button[data-group=Build]");
  await pickTool(page, 1);
  await page.waitForFunction(() => document.getElementById("number").textContent === "Wave 01");
  const stick = { ...(await center("#stick")), id: 1 },
    attack = { ...(await center("#attack")), id: 2 };
  const ammo = async () => parseInt(await page.locator("#amount").textContent());
  const fired = async (before) =>
    page.waitForFunction((n) => parseInt(document.querySelector("#amount").textContent) < n, before);
  assert.equal(await ammo(), 60);
  if (cdp) {
    // Move while resting the other thumb in the center, then shoot straight up.
    const right = { ...stick, x: stick.x + 38 };
    await touch("touchStart", stick);
    await touch("touchStart", stick, attack);
    await touch("touchMove", right, { ...attack, x: attack.x + 3 });
    await page.waitForFunction(() => document.querySelector("#stick b").style.transform.includes("32px"));
    await page.waitForTimeout(300);
    assert.equal(await ammo(), 60);
    await touch("touchMove", right, { ...attack, y: attack.y - 74 });
    await fired(60);
    await page.waitForFunction(() => document.querySelector("#attack b").style.transform.includes("-32px"));
    await touch("touchMove", right, attack);
    const stopped = await ammo();
    await page.waitForTimeout(270);
    assert.equal(await ammo(), stopped);
    await touch("touchMove", right, { ...attack, x: attack.x - 36 });
    await fired(stopped);
    await touch("touchEnd");
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".joystick b")].every((knob) => !knob.style.transform),
    );
    await touch("touchStart", stick, attack);
    await touch("touchMove", right, { ...attack, x: attack.x - 36 });
    await touch("touchCancel");
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".joystick b")].every((knob) => !knob.style.transform),
    );
    await pinch();
    assert.equal(await scale(), 1);
  } else {
    // Playwright's WebKit supports taps, plus pointer drags via the mouse.
    await page.mouse.move(attack.x, attack.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    assert.equal(await ammo(), 60);
    await page.mouse.move(attack.x - 40, attack.y);
    await fired(60);
    await page.mouse.up();
  }
  const after = await ammo();
  await page.touchscreen.tap(185, 395);
  await page.touchscreen.tap(185, 395);
  await page.waitForTimeout(270);
  assert.equal(await ammo(), after);
  await pickTool(page, 2);
  assert.equal(await page.locator("#item").textContent(), "Barricade");
  await tap("#pause");
  await page.locator("[data-act=resume]").waitFor({ state: "visible" });
  assert.equal(await page.locator("#player-name").inputValue(), "Fox 2");
  assert.equal(await gesture("#player-name", "contextmenu"), false);
  assert.equal(await gesture("#player-name", "selectstart"), false);
  assert.equal(await scale(), 1);
  assert.deepEqual(errors, []);
  if (!process.argv[2]) await checkTouchActions(browser);
  console.log(
    engine.name(),
    "mobile zoom, selection and manual aim checks passed",
    cdp ? "including two-thumb play, pinch and menu swipe" : "including Safari gesture events and taps",
  );
} finally {
  await browser.close();
}
