// The hosted page can open a shared guide or ranking without loading
// multiplayer code. Standalone exports already have everything in the page.
import { guideControls, keepPanelFocus, labelChallenge } from "./menu-controls.ts";
import { challengeWave } from "./share.ts";
declare const __RANKED__: boolean;

const el = (id: string) => document.getElementById(id)!;
const hash = location.hash;
const goal = challengeWave(hash);
if (goal) labelChallenge(goal);
const invite = /^#room=([A-Z2-9]{6})$/i.exec(hash);
const view = invite
  ? "joining"
  : hash === "#leaderboard"
    ? "leaderboard"
    : hash === "#debug"
      ? "debug"
      : /^#guide(\/|$)/.test(hash)
        ? "field"
        : undefined;
const listeners = new AbortController();
const { signal } = listeners;
let pending: HTMLElement | null = null;
let controller: { index: number; held: boolean[] } | undefined;
let loading = false;
function failed() {
  // Reload the same URL, including the invite or target still in its hash.
  listeners.abort();
  el("home").hidden = el("utility").hidden = true;
  el("overlay").hidden = false;
  el("panel").innerHTML =
    '<h2 id="heading">Couldn’t load the game</h2><p>Check your connection and try again.</p>' +
    '<button id="reload" class="button gold">Try again</button>';
  el("reload").onclick = () => location.reload();
  el("reload").focus();
}
async function start() {
  if (loading) return;
  loading = true;
  try {
    const game = await import("./main.js");
    listeners.abort();
    if (controller) game.menuPress(controller.index, controller.held);
    else if (pending) {
      pending.removeAttribute("aria-busy");
      // A history change during loading can replace the original dialog.
      const current = pending.isConnected
        ? pending
        : document.querySelector<HTMLElement>('#panel [data-act="' + pending.dataset.act + '"]');
      if (current?.getClientRects().length) current.click();
    }
  } catch {
    failed();
  }
}
// Keep the first press on a slow link. Links to the article and map, form
// controls and the field guide's own tabs keep their native behavior.
function press(button: HTMLElement | null) {
  if (!button || pending || controller) return;
  pending = button;
  button.setAttribute("aria-busy", "true");
  void start();
}
document.addEventListener(
  "click",
  (event) => {
    if (event.target instanceof Element) press(event.target.closest("[data-act]"));
  },
  { signal },
);
document.addEventListener(
  "keydown",
  (event) => {
    keepPanelFocus(event);
    if (event.repeat) return;
    if (event.key === "Escape" && el("panel").querySelector("#joining")) location.replace("/");
    if (event.key === "Escape") press(document.querySelector("#panel [aria-label=Close]"));
    if (event.key === "Enter" && !view && !document.activeElement?.matches("button, a, input"))
      press(document.querySelector("[data-act=solo]"));
  },
  { signal },
);
window.addEventListener("popstate", start, { signal });
// Gamepads have no button events. Sample an attached pad until the usual
// game loop takes over, so a short press can finish before the download.
let padFrame = 0;
function samplePad() {
  cancelAnimationFrame(padFrame);
  if (signal.aborted || pending || controller) return;
  let pads;
  try {
    pads = navigator.getGamepads();
  } catch {
    return;
  }
  const standard = Array.from(pads).filter((pad) => pad?.connected && pad.mapping === "standard");
  if (!standard.length) return;
  const pressed = standard.find((pad) => pad?.buttons.some((button) => button.pressed));
  if (pressed && !document.hidden && document.hasFocus()) {
    controller = { index: pressed.index, held: pressed.buttons.map((button) => button.pressed) };
    void start();
  } else padFrame = requestAnimationFrame(samplePad);
}
if ((!hash || goal || view) && view !== "joining" && typeof navigator.getGamepads === "function") {
  window.addEventListener("gamepadconnected", samplePad, { signal });
  samplePad();
}
if (view) {
  const template = el(view + "-template") as HTMLTemplateElement;
  document.documentElement.dataset.title = document.title;
  el("panel").replaceChildren(template.content.cloneNode(true));
  if (invite) el("code").textContent = invite[1].toUpperCase();
  else
    document.title = (view === "field" ? "Field Guide" : el("heading").textContent) + " · " + document.title;
  el("home").hidden = el("utility").hidden = true;
  el("overlay").hidden = false;
  if (view === "leaderboard") el("scores").focus({ preventScroll: true });
  if (view === "debug") (el("player-name") as HTMLInputElement).disabled = true;
  if (view === "field") {
    const highlight = guideControls(el("field"), (index) => {
      history.replaceState(history.state, "", "#guide/" + highlight(index));
    });
    highlight();
  }
}
// Give the browser a frame to show the menu before preparing sprites and
// controls. A press above or a reconnect never waits for a paint.
if (!document.hidden && (!hash || view || goal)) {
  await document.fonts.ready;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
if (view && view !== "joining" && !loading) {
  try {
    const { firstMenu } = await import("./menu.js");
    if (!loading) firstMenu(view, __RANKED__);
  } catch {
    if (!loading) failed();
  }
}
if (!view || view === "debug" || view === "joining") void start();
