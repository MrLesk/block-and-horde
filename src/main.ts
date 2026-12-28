import { COLOSSUS, LASHER, BLOATER } from "./infected.ts";
import { renderSVG } from "uqr";
import { og } from "@opengamehq/sdk";
import { embers, icon } from "./art.ts";
import {
  Game,
  ARMOR_CRATES,
  ARMOR_PLATE,
  armorLevel,
  BAZOOKA,
  CRATE_TICKS,
  FLAMETHROWER,
  GRENADE,
  LAUNCHER,
  isLob,
  HZ,
  KILLS_PER_BARRICADE,
  toolbar,
  REVIVE_TICKS,
  PISTOL,
  UZI,
  SNIPER,
  TURRET,
  SNARE,
  RAPID_TICKS,
  checksum,
  checkpointHash,
  cleared,
  cleanInput,
  equipment,
  defenseSlots,
  idle,
  isSlot,
  isStructure,
  variants,
  waveBudget,
  type Frame,
  type World,
  type Plan,
  type Player,
  type Slot,
} from "./game.ts";
import { combatEffects } from "./effects.ts";
import { InputBuffer } from "./input-buffer.ts";
import { areaOf } from "./area-address.ts";
import { mapView, liveMap, regionMap, selectRegion, saveReport, showPreview } from "./placement-view.ts";
import { Prediction } from "./prediction.ts";
import { chooseTarget, nearestRescue, SPECTATE_TICKS } from "./regions/spectate.ts";
import { markFacingOnly, type Sample } from "./wire.ts";
import { Arena } from "./render.ts";
import { Minimap, mapKey } from "./minimap.ts";
import { BirdView } from "./bird-view.ts";
import { TeamOrders, zone, type Order } from "./map-orders.ts";
import { beginSolo, finishSolo, leaderboard, soloExit } from "./leaderboard.ts";
import { finish } from "./results.ts";
import {
  forgetSeat,
  keepSeat,
  matchLocation,
  playedHere,
  rememberMatch,
  takeSeat,
  validMatch,
  type ReturnSeat,
} from "./match-link.ts";
import { resultRow, type ResultRow } from "./match.ts";
import { MatchBoard } from "./match-board.ts";
import { roleIcon, roleOf, type Role } from "./roles.ts";
import { button, link, close, nameField } from "./menu-markup.ts";
import { fillMenu, initial, type LinkView } from "./menu.ts";
import { keepPanelFocus, labelChallenge } from "./menu-controls.ts";
import { challengeTitle, challengeWave } from "./share.ts";
import { Controls, hotkey } from "./controls.ts";
import { ActionBar } from "./action-bar.ts";
import { categoryOf, lookupGuard, shortcut, toolIcon } from "./tools.ts";
import { Room, roomCode, type Packet } from "./room.ts";
import { HOST_REJOIN_MS } from "./session.ts";
import { DebugRoom, DEBUG_BUILD_TICKS } from "./debug-room.ts";
import { badgeIcon, badges } from "./connection.ts";
import { cleanName } from "./names.ts";
import { SurvivorPicker, portrait } from "./survivor-picker.ts";
import { autoPreset, cleanPreset } from "./survivors.ts";
import { GAME_VERSION } from "./version.ts";
import * as sound from "./audio.ts";

declare const __TEST__: boolean;
declare const __PREVIOUS__: boolean;
declare const __HOSTED__: boolean;
declare const __RANKED__: boolean;
declare const __OPENGAME__: boolean;
const platformReady = __OPENGAME__ ? og.init() : undefined;
let platformPaused = false;
const hosted = typeof __HOSTED__ !== "undefined" && __HOSTED__ && location.protocol !== "file:";
const ranked = (hosted || __OPENGAME__) && __RANKED__ && location.protocol !== "file:";
let soloRun: ReturnType<typeof beginSolo> | undefined;
let soloTicket: string | undefined;
let exitAttempt = 0;
let savingScore: Promise<void> | undefined;
let match: string | undefined;
let returning: ReturnSeat | undefined;
const options = new URLSearchParams(location.search);
let preview = options.get("placement") === "1";
// Historical comparisons are available to the test driver only. A
// production invite always runs the same game, regardless of query flags.
const shards = !__TEST__ || (options.has("shards") ? options.get("shards") === "1" : !preview);
const el = (id: string) => document.getElementById(id)!;
const homeTitle = document.documentElement.dataset.title || document.title;
let goal = 0;
const canvas = el("arena") as HTMLCanvasElement;
const arena = new Arena(canvas, el("build-lens") as HTMLCanvasElement, initial.scenery);
const teamOrders = new TeamOrders();
const minimap = new Minimap(el("minimap") as HTMLCanvasElement, arena, teamOrders);
const controls = new Controls(arena, canPlay, guide, active);
const bird = new BirdView(arena, teamOrders, {
  player: () =>
    active() && !platformPaused && !waiting ? game?.w.players.find((p) => p.id === own()) : undefined,
  interrupt: () => {
    controls.clear();
    controls.mouse = null;
  },
  label: (id) => labelFor(id),
  issue: (kind, tile) => {
    const order = { id: own(), kind, tile };
    markOrder(order);
    if (!room?.match) return;
    const packet = { type: "mapOrder" as const, match: room.match, ...order };
    if (room.host) room.broadcast(packet);
    else room.send(1, packet);
  },
});
// Browsers can drop the synthetic click when another finger is already
// steering. Activate on first contact and suppress the later native click.
for (const area of [el("slots"), el("mobile"), el("spectate"), el("minimap-frame")]) {
  area.addEventListener(
    "touchstart",
    (event) => {
      const button = (event.target as Element).closest("button");
      if (event.defaultPrevented || !button || !active()) return;
      event.preventDefault();
      button.click();
    },
    { passive: false },
  );
}
const grouped = options.get("controls") !== "classic";
const bar = grouped ? new ActionBar(controls, canPlay, guide, hint, bird) : undefined;
// The hosted menu may have received a controller tap before this code loaded.
export function menuPress(index: number, held: boolean[]) {
  if (!game && !room && !document.hidden && document.hasFocus()) bar?.pad.menuPress(index, held);
}
const slots = grouped
  ? []
  : equipment.map((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.slot = String(index);
      button.title = item.name + ("tip" in item ? " · " + item.tip : "");
      const category = isSlot(index) && categoryOf(index);
      if (category) {
        button.title = category + " · " + button.title;
        button.setAttribute("aria-description", category);
        button.dataset.category = category;
      }
      button.setAttribute("aria-label", item.name);
      button.setAttribute("aria-keyshortcuts", hotkey(index));
      button.innerHTML = "<span>" + hotkey(index) + "</span>" + icon(item.icon);
      if (item.after) button.innerHTML += icon("lock");
      if ("hp" in item) button.innerHTML += '<b class="stock" id="blocks-' + index + '"></b>';
      if (index === GRENADE) {
        button.innerHTML += '<b class="stock" id="grenade-count"></b>';
        button.setAttribute("aria-keyshortcuts", hotkey(GRENADE) + " G");
      }
      button.insertAdjacentHTML("beforeend", lookupGuard);
      button.onclick = () => {
        if (!canPlay() || !isSlot(index)) return;
        if (!controls.available(index)) return guide(index);
        controls.select(index);
        sound.unlock();
        sound.select();
        guide();
        canvas.focus({ preventScroll: true });
      };
      return button;
    });
if (!bar) {
  const weapons = el("weapons");
  const defenses = el("defenses");
  for (const slot of toolbar) (isStructure(slot) ? defenses : weapons).append(slots[slot]);
  el("dock").style.setProperty("--weapon-slots", String(weapons.childElementCount));
  el("dock").style.setProperty("--defense-slots", String(defenses.childElementCount));
}
let rewardSlot = -1,
  rewardUntil = 0;
const reward = el("unlock");
reward.onclick = () => {
  if (!canPlay() || !isSlot(rewardSlot)) return;
  if (bar) bar.choose(rewardSlot);
  else slots[rewardSlot]?.click();
};
function showReward(wave: number, tick: number) {
  rewardSlot = equipment.findIndex((item) => item.after === wave);
  if (!isSlot(rewardSlot)) return;
  const item = equipment[rewardSlot];
  if (!("tip" in item)) return;
  const turret = rewardSlot === TURRET;
  const caption = turret ? "In gold crates" : "Unlocked";
  let key = bar ? shortcut(rewardSlot) : hotkey(rewardSlot);
  if (bar?.pad.active) key = turret ? "Hold LT" : "";
  else if (controls.touch) key = "";
  else if (turret && controls.build) key = hotkey(rewardSlot);
  reward.innerHTML =
    icon(item.icon) +
    "<span><small>" +
    caption +
    "</small> " +
    item.name +
    "<em>" +
    item.tip +
    "</em></span>" +
    (key ? "<kbd>" + key + "</kbd>" : "") +
    lookupGuard;
  rewardUntil = tick + 5 * HZ;
  reward.hidden = false;
  sound.reward();
}
const guestInputs = new Map<number, InputBuffer>();
const prediction = new Prediction();
let game: Game | null = null,
  room: Room | null = null;
let debugRoom: DebugRoom | undefined;
let roster = [1],
  paused = false,
  sawCrate = false,
  skip = false,
  waiting = false;
let down = false,
  watchAt = 0,
  watching = 0,
  canCycle = false;
let view = "home",
  returnTo = "home",
  retryCode = "",
  toaster = 0,
  copyTimer = 0,
  noticeUntil = 0,
  hintUntil = 0;
let recentStepMs = 0,
  lastStep = 0,
  nextStep = 0,
  best = Number(sound.saved("best") || 0);
const own = () => room?.id ?? 1;
const host = () => !room || room.host;
// A local test player can host. Route menu commands to that client
// without giving this seat any extra game or network authority.
const manager = () => debugRoom?.owner ?? (room?.host ? room : undefined);
const canManage = () => !room || !!manager();
const orders = () => !room || (!room.regions.active && room.play.host);
const pathFor = (id: number) => room?.pathFor(id) ?? "direct";
const labelFor = (id: number, names = room?.names) => names?.label(id) || (id === own() ? "YOU" : "P" + id);
const debugLabel = (id: number) => {
  const name = id === own() ? "YOU" : room?.names.label(id);
  return "P" + id + (id === room?.leaderId ? " HOST" : name ? " " + name : "");
};
const roles = (id: number): Role => (room ? roleOf(id, room.leaderId, room.regions.directory?.layout) : "");
const matchBoard = new MatchBoard();
let matchRows: ResultRow[] | undefined;
let lastRole: Role = "";
function newMatch() {
  bird.close();
  teamOrders.reset();
  matchRows = undefined;
  matchBoard.reset();
}
function updateScores(final = false) {
  if (!game || (!final && !paused)) return;
  const ids = room ? roster : game.w.players.map((p) => p.id);
  const local = own();
  const names = room?.departures.labels(room.names, ids);
  const values = matchRows ?? game.w.players.filter((p) => !game!.viewOnly || p.id === local).map(resultRow);
  matchBoard.update(
    ids,
    local,
    (id) => (id === local && !room ? playerName || "YOU" : labelFor(id, names)),
    roles,
    values,
    final,
    room?.departures.snapshot(),
  );
}

const savedName = sound.saved("name");
let playerName = cleanName(savedName);
const picker = new SurvivorPicker(cleanPreset(sound.saved("preset")), (preset) => {
  sound.save("preset", preset ?? "");
  room?.setProfile(playerName, preset);
});
const presetFor = (id: number) => (id === own() ? picker.preset : room?.names.preset(id)) ?? autoPreset(id);
let editedName = savedName !== null;

function setPlayerName(name: string, editing?: HTMLInputElement) {
  playerName = name;
  // The dialog can be open over a lobby, a pause screen or the OpenGame home.
  for (const field of document.querySelectorAll<HTMLInputElement>(".nickname input"))
    if (field !== editing) field.value = name;
  room?.setProfile(name, picker.preset);
  updateScores();
}

function bindNameField(id = "player-name") {
  const field = document.getElementById(id) as HTMLInputElement | null;
  if (!field) return;
  const wrapper = field.closest(".identity");
  if (wrapper && view !== "home") picker.mount(wrapper, own());
  field.value = playerName;
  let timer = 0;
  const commit = () => {
    clearTimeout(timer);
    const name = cleanName(field.value);
    if (document.activeElement !== field) field.value = name;
    if (name === playerName) return;
    sound.save("name", name);
    setPlayerName(name, field);
  };
  field.oninput = (e) => {
    editedName = true;
    clearTimeout(timer);
    if (!(e as InputEvent).isComposing) timer = window.setTimeout(commit, 500);
  };
  field.onblur = commit;
  // The native dialog form handles Enter and Escape on its own.
  if (field.form) return;
  field.onkeydown = (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.stopPropagation();
    if (e.isComposing) return;
    e.preventDefault();
    field.blur();
  };
}
bindNameField("survivor-name");

function active() {
  return !!game && !game.w.over && !paused && view === "game";
}
function canPlay() {
  return !bird.open && !platformPaused && active() && !!game?.w.players.find((p) => p.id === own())?.health;
}
function localTarget(w: World, direction = 0) {
  const live = w.players
    .filter((p) => p.health > 0)
    .map((p) => p.id)
    .sort((a, b) => a - b);
  watching = chooseTarget(live, watching, direction);
  canCycle = live.length > 1;
}
function cycleTeammate(direction: -1 | 1) {
  if (!game || !active() || !down || !canCycle || game.w.tick < watchAt || canPlay()) return;
  if (game.viewOnly) room?.regions.spectate(direction);
  else localTarget(game.w, direction);
}
function spectator(w: World, me: Player) {
  const out = !me.health && !w.over;
  if (out !== down) {
    down = out;
    controls.clear();
    el("hud").classList.toggle("down", down);
    el("spectate").hidden = el("death").hidden = true;
    if (down) {
      bird.close();
      if (!game?.viewOnly) watchAt = w.tick + SPECTATE_TICKS;
      notice("", 0);
      hintUntil = 0;
    } else watchAt = 0;
  }
  if (!down) {
    watching = 0;
    canCycle = false;
    return;
  }
  const remaining = Math.max(0, watchAt - w.tick);
  const revive = me.revive ? "Reviving you · " + Math.floor((me.revive * 100) / REVIVE_TICKS) + "%" : "";
  el("death").hidden = !remaining;
  el("spectate").hidden = !!remaining;
  if (remaining) {
    setText("death-timer", "Spectating in " + Math.ceil(remaining / HZ) + "s");
    setText("death-return", revive || "A teammate can revive you");
    el("death-return").classList.toggle("reviving", !!me.revive);
    el("death").style.setProperty("--remaining", String(remaining / SPECTATE_TICKS));
    return;
  }
  if (!game?.viewOnly) localTarget(w);
  const target = w.players.find((p) => p.id === watching && p.health > 0);
  el("watch-prev").hidden = el("watch-next").hidden = !canCycle;
  el("watch-health").hidden = !target;
  setText("watch-title", target ? "Watching" : "You're down");
  setText("watch-name", target ? labelFor(target.id) : "Waiting for a teammate");
  setText("watch-hp", target?.health ?? "");
  el("watch-armor").hidden = !target?.armor;
  setText("watch-points", target?.armor ?? "");
  el("watch-return").classList.toggle("reviving", !!me.revive);
  setText("watch-return", revive || "Back next wave or when revived");
  return target;
}
// A guest leading the simulation still has the regular guest menu. Its own
// fighter goes idle in that menu while the match continues for everyone.
function simulating() {
  return (
    active() ||
    (!!room &&
      !room.host &&
      room.play.host &&
      view === "pause" &&
      !paused &&
      !waiting &&
      !!game &&
      !game.w.over)
  );
}
function updateMusic() {
  const menu = view === "home" || view === "volume";
  sound.updateMusic(game?.w ?? null, watching || own(), document.hidden || (!menu && !active()));
}
const versionLabel = '<small class="game-version">v' + GAME_VERSION + "</small>";
function homeLink() {
  if (!room || game?.w.over) return link("home", "Back to menu");
  if (!room.host || (!room.local && roster.length > 1)) return link("home", "Leave game");
  return link("home", game ? "End game for everyone" : "Cancel game");
}

let gameClock: number | undefined;
function show(layer: string) {
  // Keep the 10 ms input timer running through every live match, including
  // co-op menus. There is nothing to sample before a match or after defeat.
  if (game && !game.w.over) gameClock ??= window.setInterval(clock, 10);
  else if (gameClock !== undefined) {
    clearInterval(gameClock);
    gameClock = undefined;
  }
  if (layer !== "game") bird.close();
  document.getElementById("player-name")?.blur();
  // A roster update can rebuild the same menu while the picker is open.
  if (layer !== view) picker.unmount();
  if (
    layer === "field" ||
    layer === "leaderboard" ||
    view === "field" ||
    view === "leaderboard" ||
    view === "debug"
  )
    document.title =
      layer === "field"
        ? "Field Guide · " + homeTitle
        : layer === "leaderboard"
          ? "Leaderboard · " + homeTitle
          : homeTitle;
  // A combat notice must not cover controls or the map after opening a menu.
  if ((view === "game" || view === "home") && layer !== view) el("toast").hidden = true;
  view = layer;
  if (preview && layer !== "game") showPreview();
  document.documentElement.classList.toggle("playing", layer === "game");
  debugRoom?.show(layer === "game" || (layer === "transfer" && !!game));
  const inGame = !!game;
  el("cover").hidden = inGame;
  el("home").hidden = layer !== "home";
  el("hud").hidden = !inGame || layer === "over";
  el("volume").hidden = layer !== "home";
  el("pause").hidden = layer !== "game";
  canvas.hidden = !inGame;
  el("overlay").hidden = layer === "game" || layer === "home";
  el("utility").hidden = !el("overlay").hidden;
  el("best").hidden = layer !== "home" || !best;
  el("best").innerHTML = icon("cup") + '<span><span class="best-prefix">Best </span>wave ' + best + "</span>";
  if (el("overlay").hidden) el("panel").replaceChildren();
  if (__OPENGAME__) {
    // Let solo players see and edit their handle before starting a ranked game.
    const actions = el("home").querySelector(".main-actions")!;
    actions.querySelector(".identity")?.remove();
    if (layer === "home") {
      actions.insertAdjacentHTML("beforeend", nameField("Public name"));
      bindNameField();
    }
  }
  if (layer === "home") picker.mount(el("utility"), own());
  if (layer === "game") {
    document.getSelection()?.removeAllRanges();
    canvas.focus({ preventScroll: true });
    guide();
  } else controls.clear();
  updateMusic();
}
function modal(layer: string, title: string, content: string) {
  show(layer);
  const panel = el("panel");
  const heading = panel.querySelector(":scope > #heading");
  const joining = layer === "fail" && document.getElementById("joining");
  if (joining && heading) {
    // Keep the room code visible so someone with an old or mistyped
    // invite can check it against the original message.
    heading.removeAttribute("id");
    joining.nextElementSibling?.remove();
    joining.insertAdjacentHTML("afterend", '<h3 id="heading">' + title + "</h3>" + content);
    joining.remove();
  } else if (layer === "lobby" && heading && heading.textContent === title) {
    // Keep an existing lobby heading in place when the connection settles.
    while (heading.nextSibling) heading.nextSibling.remove();
    heading.insertAdjacentHTML("afterend", content);
  } else panel.innerHTML = '<h2 id="heading">' + title + "</h2>" + content;
  if (layer === "pause" || layer === "waiting") {
    el("panel").insertAdjacentHTML(
      "beforeend",
      '<button data-act="friendly" role="switch" aria-label="Friendly fire, including self-damage and blast damage to walls"><span>Friendly fire <small>Blasts hit you and walls</small></span><b></b></button>' +
        mix(nameField()) +
        versionLabel,
    );
    friendlySwitch();
  }
  if (layer === "volume" || layer === "pause" || layer === "waiting") {
    bindVolume("music-volume", sound.musicVolume, sound.setMusicVolume);
    bindVolume("effects-volume", sound.effectsVolume, sound.setEffectsVolume);
    audioButtons();
  }
  if (layer === "over" || (paused && (layer === "pause" || layer === "waiting"))) {
    updateScores(layer === "over");
    matchBoard.mount(el("panel"));
  }
  bindNameField();
  el("overlay").scrollTop = 0;
  el("panel").querySelector<HTMLElement>(".button:not(:disabled), .link")?.focus({ preventScroll: true });
}
function toast(text: string) {
  el("toast").textContent = text;
  el("toast").hidden = false;
  clearTimeout(toaster);
  toaster = window.setTimeout(() => (el("toast").hidden = true), 2400);
}
function notice(text: string, duration = 1100) {
  el("notice").textContent = text;
  noticeUntil = performance.now() + duration;
}
function hint(text: string, duration = 1500) {
  el("hint").textContent = text;
  hintUntil = performance.now() + duration;
}
function ammoText(count: number, limit: number) {
  return count + " / " + limit;
}
function supply(player: Player, repair?: Plan, removeOnly = false) {
  const slot = repair?.kind ?? controls.slot;
  const item = equipment[slot];
  const action = bar?.marking ?? (controls.salvage ? "Salvage" : undefined);
  setText("item", action || item.name);
  if (bar) bar.supply(player, repair?.kind);
  else {
    setText("grenade-count", player.grenades);
    for (const index of defenseSlots) setText("blocks-" + index, player[equipment[index].stock]);
  }
  let resource = slot === FLAMETHROWER ? "Fuel" : "Ammo",
    amount = "∞",
    low = false;
  if (action) {
    resource = "";
    amount = action === "Salvage" ? (removeOnly ? "No return" : "Recover") : "Mark once";
    low = removeOnly;
  } else if ("hp" in item) {
    const left = player[item.stock];
    resource = repair ? "Repair" : bar ? "Build" : categoryOf(slot) ?? "Build";
    amount = left + " left";
    low = left === 0;
  } else if ("stock" in item) {
    const left = player[item.stock];
    amount = ammoText(left, item.capacity);
    low = left <= Math.max(1, Math.floor(item.capacity / 6));
  }
  setText("resource", resource);
  setText("amount", amount);
  el("amount").classList.toggle("low", low);
}
function guide(attempt?: Slot) {
  if (attempt !== undefined && !controls.available(attempt)) {
    const item = equipment[attempt];
    hint(
      item.after > controls.cleared ? item.name + " unlocks after wave " + item.after : item.name + " empty",
    );
    return;
  }
  const slot = controls.slot;
  slots.forEach((button, index) => {
    if (!isSlot(index)) return;
    const item = equipment[index];
    const locked = item.after > controls.cleared;
    button.classList.toggle("locked", locked);
    button.disabled = !locked && !controls.available(index);
    button.setAttribute("aria-label", locked ? item.name + ", unlocks after wave " + item.after : item.name);
    button.setAttribute("aria-pressed", String(index === slot));
  });
  if (slot === rewardSlot) reward.hidden = true;
  el("amount").classList.toggle("infinite", slot === PISTOL && !bar?.marking);
  const player = game?.w.players.find((p) => p.id === own());
  if (game && player) supply(player);
  if (bar) bar.render();
  else classicGuide(slot);
  if (controls.touch) touchAim(controls.slot);
  hintUntil = 0;
}
function classicGuide(slot: Slot) {
  const span = (key: string, name: string) => "<span><kbd>" + key + "</kbd> " + name + "</span>";
  el("guide").innerHTML = controls.build
    ? span("Click", "Build / repair") +
      span("Drag", "Build a row") +
      span("X", "Salvage") +
      span("Wheel", "Cycle") +
      span("B", "Exit build")
    : span("WASD", "Move") +
      span("Click", slot === GRENADE ? "Throw" : "Fire") +
      span("Space", "Auto-fire") +
      span("G", "Grenade") +
      span("Wheel", "Cycle") +
      span("B", "Build");
  el("touchbuild").classList.toggle("active", controls.build);
  el("salvage").classList.toggle("active", controls.salvage);
  el("salvage").hidden = !controls.build;
}
function touchAim(slot: Slot) {
  const pad = el("attack");
  const marker = bar?.marking;
  const placing = !!bar && controls.build;
  let image = icon("target");
  let label = "Aim and fire";
  if (marker) {
    image = toolIcon(marker);
    label = "Aim and release to mark";
  } else if (placing) {
    image = controls.salvage ? toolIcon("Salvage") : icon("hammer");
    label = controls.salvage ? "Aim and release to salvage" : "Aim and release to build";
  } else if (isLob(slot) || slot === BAZOOKA) {
    image = icon(equipment[slot].icon);
    label = slot === GRENADE ? "Drag and release to throw" : "Aim and release to fire";
  }
  pad.firstElementChild!.innerHTML = image;
  pad.classList.toggle("release", !!marker || placing || isLob(slot) || slot === BAZOOKA);
  pad.setAttribute("aria-label", label);
}
function how() {
  returnTo = view;
  const line = (action: string, key: string) =>
    '<div class="rule"><span>' + action + "</span><span>" + key + "</span></div>";
  const keys = (...names: string[]) => names.map((name) => "<kbd>" + name + "</kbd>").join(" ");
  const touch = controls.touch;
  modal(
    "help",
    "How to play",
    close("back") +
      "<p>Waves start right away. Build barricades while the horde approaches. " +
      "To revive a friend, stay close and avoid hits for " +
      REVIVE_TICKS / HZ +
      " seconds. If you go down, the camera stays with you for " +
      SPECTATE_TICKS / HZ +
      " seconds. Then you can watch teammates until you're revived or the wave ends.</p><hr>" +
      "<p>The minimap shows the whole arena. The frame marks your view.</p>" +
      mapKey +
      "<p>Open bird view with " +
      (bar?.pad.active
        ? "the View button"
        : touch
          ? "a tap on the minimap"
          : keys("V") + " or a click on the minimap") +
      ". You stand still and can take damage. Choose Attack or Defend, then " +
      (bar?.pad.active ? "aim with the stick and press A" : touch ? "tap a point" : "click a point") +
      " to signal your team for 10 seconds. Close the map to fight again.</p><hr>" +
      (bar
        ? bar.instructions(line)
        : line("Move", touch ? "Left stick" : keys("WASD") + " or arrows") +
          line("Switch teammate", touch ? "Tap the arrows while down" : keys("←", "→") + " while down") +
          line("Aim and fire", touch ? "Drag the right stick" : keys("Left click")) +
          (touch ? line("Stop firing", "Release the stick") : line("Auto-fire at nearest", keys("Space"))) +
          (touch
            ? line("Switch item", "Tap a slot")
            : line("Weapons", keys("1–6", hotkey(FLAMETHROWER), hotkey(SNIPER), hotkey(LAUNCHER))) +
              line("Buildings", keys("7–9", "0", hotkey(TURRET), hotkey(SNARE))) +
              line("Cycle items", "Mouse wheel")) +
          line(
            "Grenade",
            touch
              ? "Tap ground or drag right stick"
              : keys("G") + " or " + keys(hotkey(GRENADE)) + " then click",
          ) +
          (touch
            ? line("Bazooka", "Aim with right stick") +
              "<p>For grenades, the bazooka and the grenade launcher, release the stick to fire. Slide back to the center to cancel. Drag farther to lob grenades farther.</p>"
            : "") +
          line("Build mode", touch ? "Bottom row or hammer" : keys("B")) +
          line("Place or repair", touch ? "Tap nearby or drag and lift" : keys("Click") + " in build mode") +
          line("Build a row", touch ? "Hold, then drag" : "Hold and drag") +
          line("Salvage", touch ? "Minus, then tap a building" : keys("X") + " over a building")) +
      "<hr><p>Defensive buildings block zombies. Traps hurt or hold zombies. Offensive buildings attack on their own. A snare holds one zombie for 30 seconds. Kill the zombie to break the snare early.</p>" +
      "<p>When you collect a gold crate or clear a wave, you get 6 barricades, 2 fortified walls and 1 of each unlocked trap. You also earn a barricade every " +
      KILLS_PER_BARRICADE +
      " kills, up to your limit.</p>" +
      "<p>Use one matching defense to repair damage. You can salvage your own defenses and the starting walls. Only intact defenses return to your supply.</p>" +
      "<p>After wave 8, each gold crate you collect gives you 1 turret. Carry up to 2. Place them behind barricades. They fire at nearby zombies on their own, but a single Brute hit can destroy one.</p>" +
      "<hr><p>When a gun runs dry, you switch to the next lower gun with ammo. This skips grenades. The pistol never runs out. The Uzi can hit two zombies in a line and gets " +
      equipment[UZI].refill +
      " rounds back per wave. Each weapon starts full. Crates and wave refills stop at its ammo limit.</p>" +
      "<p>Shoot cars, trucks or red barrels to blast nearby zombies. Wrecks still block the way. Break wooden boxes to open a path and sometimes find a gold crate.</p>" +
      "<p>Tougher zombies drop gold crates more often. Move close to one within " +
      CRATE_TICKS / HZ +
      " seconds for armor, health, ammo, defenses and " +
      RAPID_TICKS / HZ +
      " seconds of rapid fire. Teammates get a little ammo too. Quick kills earn extra drops.</p>" +
      "<p><strong>Armor</strong> takes damage before health. Your first gold crate equips a vest. " +
      "Every crate you collect repairs it. Your level lasts until the end of the match.</p>" +
      ARMOR_CRATES.map((count, i) =>
        line(count + (count === 1 ? " crate" : " crates"), "Level " + (i + 1) + " · " + (i + 1) * ARMOR_PLATE + " armor"),
      ).join("") +
      "<p>Follow the pink arrow to revive a teammate. The host can switch on friendly fire in Pause. Teammates can then hit each other, and explosions can damage you and your walls.</p>" +
      "<hr><p>Clear waves to unlock gear for the whole team. A new run resets your gear.</p>" +
      equipment
        .map((item, i) =>
          item.after && isSlot(i)
            ? line(
                "Clear wave " + item.after,
                (touch || bar?.pad.active ? "" : keys(bar ? shortcut(i) : hotkey(i)) + " ") + item.name,
              )
            : "",
        )
        .join("") +
      "<p>Shots fly over defenses. Nearby blasts can set off blast walls. Stay clear of dying Bloaters. Their gas can hurt you even with friendly fire off.</p>" +
      button("back", "Got it", "", "gold"),
  );
}
function friendlySwitch() {
  const button = el("panel").querySelector<HTMLButtonElement>('[data-act="friendly"]');
  if (!button || !game) return;
  const on = game.w.friendlyFire;
  button.setAttribute("aria-checked", String(on));
  button.disabled = !canManage();
  button.querySelector("b")!.textContent = on ? "On" : "Off";
}
function setFriendlyFire(enabled: boolean) {
  if (!game) return;
  game.w.friendlyFire = enabled;
  friendlySwitch();
  if (room && !room.regions.active && room.play.host) state();
}
function pauseMenu() {
  const owner = manager();
  if (owner && !owner.canOrder) return toast("Reconnecting…");
  if (!game || game.w.over) return;
  if (canManage()) {
    if (!paused) {
      if (owner?.regions.admin("pause") || owner?.authority.admin("pause")) return;
      if (debugRoom) return toast("Waiting for the area map");
      paused = true;
      guestInputs.clear();
      room?.broadcast({ type: "pause", value: true });
    }
    modal(
      "pause",
      "Paused",
      button("resume", "Resume", "play", "gold") +
        button("host", "Invite friends", "team") +
        button("help", "How to play", "book") +
        ((preview || debugRoom) &&
        (owner?.placement.latest || owner?.authority.active || owner?.regions.running)
          ? button("placement", "Area map", "target")
          : "") +
        button("restart", "Restart", "restart") +
        homeLink(),
    );
  } else if (paused) {
    modal("waiting", "Paused", "<p>Waiting for the game to resume.</p>" + homeLink());
  } else {
    modal(
      "pause",
      "Co-op",
      "<p>The battle continues while this menu is open.</p>" +
        button("resume", "Return to fight", "play", "gold") +
        homeLink(),
    );
  }
}
function resume() {
  const owner = manager();
  if (owner && !owner.canOrder) return toast("Reconnecting…");
  if (!game) return;
  if (canManage()) {
    if (owner?.regions.admin("resume") || owner?.authority.admin("resume")) return;
    paused = false;
    nextStep = performance.now();
    room?.broadcast({ type: "pause", value: false });
  }
  if (!paused) show("game");
  else pauseMenu();
}
async function publishResult(w: World, status?: HTMLElement) {
  // A camera may show only the player being followed. Capture the full
  // room roster and current names synchronously before anyone leaves.
  const score = finish(w, room ? roster : [1], room?.names, playerName);
  let place: number | undefined;
  try {
    place = room ? await room.finishRun(score) : await finishSolo(soloRun, score);
  } catch {
    // Leaderboard availability never blocks the result or a rematch.
  }
  const message =
    place === undefined ? "Score unavailable" : place > 0 ? "Global rank #" + place : "Outside the top 1,000";
  if (status) status.textContent = message;
  else if (view === "home") toast(message);
}
// Only an actual exit can end an unfinished run. A restart, a background
// tab and an internal reset never come through here.
function leaveRun(pageClosing: boolean) {
  const w = game?.w;
  if (!ranked || debugRoom || !match || !host() || !w || w.over || !w.wave) return;
  if (room) {
    // The room service decides whether a teammate can take over. If the
    // room empties, only its final owner belongs in the exit result.
    const owner = room;
    owner.departRun(finish(w, [owner.id], undefined, playerName));
    return () => owner.departRun();
  }
  if (!pageClosing && soloRun) {
    savingScore = publishResult(w);
  } else if (soloTicket) {
    const ticket = soloTicket,
      attempt = ++exitAttempt;
    soloExit(ticket, attempt, finish(w, [1], undefined, playerName));
    return () => soloExit(ticket, attempt);
  }
}
// Some WebKit tab closes only give us beforeunload. It can also precede
// a cancelled navigation. Never block the browser or ask for confirmation.
let undoExit: (() => void) | undefined;
function cancelExit() {
  undoExit?.();
  undoExit = undefined;
}
function beforeUnload() {
  if (undoExit) return;
  const cancel = leaveRun(true);
  if (!cancel) return;
  undoExit = cancel;
  window.setTimeout(() => {
    if (undoExit === cancel) cancelExit();
  }, 1000);
}
function end(complete = false) {
  if (!game) return;
  if (view === "over") {
    // A surviving guest may be elected to start the next match. Leave
    // the names, roles and order of the finished game untouched.
    const waiting = document.getElementById("rematch-wait");
    if (waiting && room?.host && room.canOrder)
      waiting.outerHTML = button("restart", "Fight again", "restart", "gold");
    return;
  }
  // Wait for the pause/end snapshot from every area. The last visible
  // camera alone cannot tell us what teammates elsewhere contributed.
  if (!complete && game.viewOnly && room?.regions.running) return;
  window.removeEventListener("beforeunload", beforeUnload);
  cancelExit();
  const w = game.w;
  if (!debugRoom) {
    best = Math.max(best, w.wave);
    sound.save("best", String(best));
  }
  const seconds = Math.floor(w.tick / HZ);
  sound.defeat();
  modal(
    "over",
    "Overrun",
    '<div class="stat">Wave ' +
      w.wave +
      "</div><hr>" +
      (goal && !debugRoom
        ? "<p>" +
          (w.wave > goal ? "You beat wave " + goal + "!" : "Reach wave " + (goal + 1) + " to win!") +
          "</p>"
        : "") +
      '<div class="rule">Team kills <b>' +
      w.kills +
      "</b></div>" +
      '<div class="rule">Survived <b>' +
      Math.floor(seconds / 60) +
      "m " +
      (seconds % 60) +
      "s</b></div>" +
      (debugRoom
        ? "<p>Debug games do not count toward your best wave.</p>"
        : '<div class="rule">Best wave <b>' + best + "</b></div>") +
      (ranked && !debugRoom
        ? __OPENGAME__
          ? '<div class="link rankings" id="rank-result" role="status">' +
            icon("cup") +
            "<span>Leaderboard</span></div>"
          : '<a class="link rankings" id="rank-result" href="/#leaderboard" target="_blank" rel="noopener noreferrer">' +
            icon("cup") +
            "<span>Leaderboard</span></a>"
        : "") +
      "<hr>" +
      (canManage()
        ? button("restart", "Fight again", "restart", "gold")
        : '<p id="rematch-wait">Waiting for a rematch.</p>') +
      (hosted && !debugRoom && w.wave > 0 ? button("challenge", "Challenge friends", "team") : "") +
      (preview && room?.placement.latest ? link("report", "Save area report") : "") +
      '<div class="row result">' +
      link("score", "Copy result") +
      homeLink() +
      "</div>",
  );
  if (ranked && !debugRoom && host() && w.over && w.wave > 0)
    savingScore = publishResult(w, el("rank-result").querySelector("span")!);
}
function closeRoom(refresh = false) {
  debugRoom?.close();
  debugRoom = undefined;
  room?.close(refresh ? "refresh" : "leave");
  room = null;
}
function clearMatch() {
  window.removeEventListener("beforeunload", beforeUnload);
  cancelExit();
  forgetSeat();
  match = undefined;
  returning = undefined;
  soloTicket = undefined;
  soloRun = undefined;
  exitAttempt = 0;
}
function syncMatchUrl() {
  if (debugRoom) return;
  if (room) match = room.match;
  if (room && match) rememberMatch(match, room.code);
  if (match) matchLocation(hosted && !room?.local, match, room?.code);
}
function home() {
  if (goal) {
    goal = 0;
    labelChallenge(0);
  }
  clearMatch();
  newMatch();
  closeRoom();
  roster = [1];
  game = null;
  paused = skip = waiting = false;
  guestInputs.clear();
  prediction.reset();
  controls.reset();
  el("toast").hidden = true;
  matchLocation(hosted);
  show("home");
}
function announceWave(wave: number) {
  const newType = variants.find((v) => v.wave === wave);
  notice("", 2600);
  const title = document.createElement("span");
  title.textContent = newType === variants[COLOSSUS] ? "Colossus!" : "Wave " + wave;
  const reminder = document.createElement("small");
  if (newType === variants[COLOSSUS]) reminder.textContent = "Build two fortified rows!";
  else if (wave === equipment[TURRET].after + 1) reminder.textContent = "Find turrets in crates!";
  else reminder.textContent = "Build barricades!";
  el("notice").append(title, " ", reminder);
  if (wave === 1 && controls.touch && !controls.build && controls.slot !== GRENADE)
    return hint("Drag the right stick to fire", 3000);
  const next = equipment.find((item) => item.after === wave);
  if (newType === variants[COLOSSUS]) {
    hint(controls.touch ? "Colossus! Dodge sideways" : "Dodge sideways. Two fortified rows daze it!", 3500);
    sound.colossus();
  } else if (newType === variants[LASHER]) hint("Lasher! Two rows stop its tentacles", 3000);
  else if (newType === variants[BLOATER]) hint("Bloater! Stay 4 tiles away", 3000);
  else if (wave > 1 && newType) hint(newType.name + " spotted!", 2600);
  else if (next) hint(next.name + " unlocks after this wave", 2400);
}
function enter() {
  if (ranked && !debugRoom) window.addEventListener("beforeunload", beforeUnload);
  syncMatchUrl();
  // Area games reset the table in preparing(). The pause scores can
  // arrive over the room connection before the first camera frame.
  if (!game?.viewOnly) newMatch();
  room?.placement.reset();
  controls.reset();
  reward.hidden = true;
  rewardSlot = -1;
  arena.reset();
  sawCrate = false;
  skip = false;
  waiting = false;
  guestInputs.clear();
  prediction.reset();
  lastStep = performance.now();
  nextStep = lastStep + 1000 / HZ;
  notice("", 0);
  updateTeam();
  if (returning && returning.match === match) {
    prediction.sequence = returning.sequence;
    const player = game!.w.players.find((p) => p.id === own());
    if (player) {
      controls.sync(player, cleared(game!.w));
      controls.select(returning.slot);
    }
  }
  returning = undefined;
  show("game");
  hud(game!.w, lastStep);
  const { wave, intermission } = game!.w;
  if (wave && !intermission) {
    announceWave(wave);
    sound.effect({ type: "wave", x: 0, y: 0 }, own());
  }
}
function preparing() {
  syncMatchUrl();
  newMatch();
  game = null;
  paused = skip = false;
  waiting = true;
  prediction.reset();
  modal("transfer", "Get ready", "<p>Gathering the team…</p>" + link("home", "Leave game"));
}
function start(opening?: World) {
  const owner = manager();
  if (owner && !owner.canOrder) return toast("Reconnecting…");
  if (!canManage()) return;
  if (owner?.regions.working) owner.regions.cancel();
  if (owner?.authority.layer) owner.authority.restore();
  const ids = debugRoom && owner ? owner.participants : roster.filter((id) => !owner?.unready.has(id));
  const fresh = new Game(ids, crypto.getRandomValues(new Uint32Array(1))[0], opening);
  if (debugRoom && !opening) fresh.w.intermission = DEBUG_BUILD_TICKS;
  // All peers use the same public match ID. The six-character room code
  // stays stable across rematches and still works for the invite QR.
  const id = roomCode() + roomCode();
  if (owner) owner.match = id;
  if (owner?.regions.enabled && !owner.regions.start(fresh.w)) {
    owner.match = match;
    return toast("Reconnecting…");
  }
  roster = ids;
  clearMatch();
  match = id;
  if (ranked && !room) {
    soloRun = beginSolo();
    void soloRun.then((ticket) => {
      if (match === id) soloTicket = ticket;
    });
  }
  if (ranked && !debugRoom) owner?.beginRun();
  if (owner?.regions.enabled) return preparing();
  game = fresh;
  paused = false;
  enter();
  state(undefined, !opening);
}
function coop() {
  modal(
    "coop",
    "Play co-op",
    close("home") +
      nameField() +
      button("host", "Create game", "team", "gold") +
      '<div class="sub">or join a friend</div><div class="row"><input aria-label="Game code" id="join-code" maxlength="6" placeholder="Game code" autocomplete="off" spellcheck="false"><button class="small" data-act="join">Join</button></div>' +
      (__OPENGAME__
        ? "<p>Join at any time. Only the host’s name appears on the public leaderboard.</p>"
        : "<p>You can join before or during a wave.</p>") +
      (!__OPENGAME__ && location.protocol !== "file:" ? link("debug", "Debug room") : "") +
      link("home", "Back to main menu"),
  );
}
function linkedMenu(layer: LinkView) {
  show(layer);
  const template = el(layer + "-template") as HTMLTemplateElement;
  el("panel").replaceChildren(template.content.cloneNode(true));
  el("overlay").scrollTop = 0;
  fillMenu(layer, () => arena.ground, ranked, savingScore);
  if (layer === "debug") bindDebug();
  else if (layer === "leaderboard") el("scores").focus({ preventScroll: true });
}
function bindDebug() {
  (el("player-name") as HTMLInputElement).disabled = false;
  bindNameField();
  el("panel").querySelector<HTMLElement>(".button")?.focus({ preventScroll: true });
}
function invite() {
  if (!room) return "";
  if (__OPENGAME__) return og.invite.link(room.code) ?? "";
  if (hosted && !room.local) return new URL("/join/" + room.code, location.href).href;
  const url = new URL(location.href);
  url.searchParams.delete("placement");
  url.searchParams.delete("shards");
  url.searchParams.delete("authority");
  url.hash = "room=" + room.code;
  return url.href;
}
function inviteQR(url: string) {
  try {
    const svg = renderSVG(url, { ecc: "M", border: 4, pixelSize: 1, blackColor: "#100f1c" });
    return '<div id="invite-qr" role="img" aria-label="Scan to join this game">' + svg + "</div>";
  } catch {
    // Unusually long addresses can exceed QR capacity. Link and code still work.
    return "";
  }
}
function inviteActions(canShare: boolean) {
  const copy = button(
    "copy",
    '<span id="copy-label" aria-live="polite">' + (canShare ? "Copy link" : "Copy invite link") + "</span>",
    "copy",
  );
  return canShare
    ? '<div class="invite-actions">' + copy + button("share-room", "Share", "share") + "</div>"
    : copy;
}
async function offerShare(data: ShareData) {
  if (!navigator.share) return false;
  try {
    await navigator.share(data);
    return true;
  } catch (error) {
    // Cancelling the system share sheet must leave the clipboard alone.
    return error instanceof DOMException && error.name === "AbortError";
  }
}
const healthLabels = new Map<number, HTMLElement>();
function showGuestList(guests: HTMLElement, r: Room) {
  // Coalesce bursts of arrivals and name changes into one list per frame.
  if (guests.ariaBusy === "true") return;
  guests.ariaBusy = "true";
  requestAnimationFrame(() => {
    if (!guests.isConnected || room !== r || view !== "lobby") return;
    const rows = document.createDocumentFragment();
    for (const id of r.paths.keys()) {
      const row = document.createElement("li");
      const name = document.createElement("bdi");
      name.textContent = labelFor(id);
      const status = document.createElement("span");
      const ready = !r.unready.has(id);
      status.textContent = ready ? "Ready" : "Not ready";
      row.classList.toggle("ready", ready);
      const survivor = presetFor(id);
      const image = portrait(survivor);
      image.alt = image.title = survivor;
      row.append(image, name, status);
      rows.append(row);
    }
    guests.replaceChildren(rows);
    guests.ariaBusy = "false";
  });
}
function updateLobby(r: Room) {
  const count = game ? roster.length : r.host ? r.paths.size + 1 : r.lobbyCount;
  const ready = r.host ? count - r.unready.size : r.lobbyReady;
  const playing = game || r.waitingToJoin;
  setText(
    "players",
    !playing && ready !== count
      ? ready + " of " + count + " ready"
      : count + (count === 1 ? " player" : " players") + (playing ? " in game" : " ready"),
  );
  const guests = document.getElementById("lobby-guests");
  if (guests) showGuestList(guests, r);
  const action = document.querySelector<HTMLButtonElement>('[data-act="ready"]');
  if (action) {
    setText("ready-label", r.waitingToJoin ? "Join" : "Mark as ready");
    action.hidden = r.guestReady;
    setText(
      "ready-status",
      r.waitingToJoin
        ? r.guestReady
          ? "Joining game…"
          : "The game has started."
        : r.guestReady
          ? "You’re ready. Waiting for the host to start."
          : "Ready players join when the host starts.",
    );
  }
}
function updateTeam() {
  if (view !== "over") updateScores();
  const team = el("teammates");
  if (view === "lobby" && room && document.getElementById("players")) updateLobby(room);
  if (healthLabels.size) {
    team.replaceChildren();
    healthLabels.clear();
  }
  // Large teams use the markers on the field. Never build a hidden roster.
  if (!room || !game || roster.length > 4) return;
  for (const id of roster) {
    if (id === own()) continue;
    const path = pathFor(id);
    const badge = badges[path];
    const ms = room.pingFor(id);
    const row = document.createElement("div");
    row.className = "mate";
    row.dataset.path = path;
    row.style.color = badge.color;
    row.innerHTML = badgeIcon(badge) + '<span></span><span class="connection"></span>';
    const name = document.createElement("bdi");
    name.textContent = labelFor(id);
    row.children[1].innerHTML = roleIcon(roles(id));
    row.children[1].append(name);
    const connection = row.children[2];
    connection.textContent = badge.label + (ms === undefined ? "" : " · " + ms + " ms");
    if (!healthLabels.size) connection.id = "route";
    const health = document.createElement("span");
    row.children[1].append(health);
    healthLabels.set(id, health);
    team.append(row);
  }
}
function lobby(quick = false) {
  if (!room) return;
  if (!game && !debugRoom) {
    clearMatch();
    matchLocation(hosted && !room.local, undefined, room.host ? undefined : room.code);
  }
  if (quick && debugRoom) {
    modal("lobby", "Quick test", '<p>Setting up two test players…</p><p id="debug-ready"></p>' + homeLink());
    debugRoom.quickStart(() => {
      if (view === "lobby" && !game) start();
    });
    return;
  }
  const isHost = canManage();
  const url = manager()?.ready ? invite() : "";
  const loopback = /^(localhost|127\..*|0\.0\.0\.0|\[::1\])$/.test(location.hostname);
  const qr = url && !room.local && !loopback && location.protocol !== "file:" ? inviteQR(url) : "";
  const code = '<div class="sub">Game code</div><div id="code">' + room.code + "</div>";
  const info = room.local
    ? "This link works in another tab of this browser."
    : loopback
      ? "This address works on this computer. Use a shared site address to invite another device."
      : "Send the link or share the code with a friend.";
  const label = game ? "Invite friends" : debugRoom ? "Debug room" : "Co-op lobby";
  const actions = isHost
    ? game
      ? button("resume", "Resume", "play", "gold") + link("pause", "Back to pause")
      : button("start", "Start game", "play", "gold") + homeLink()
    : (debugRoom
        ? "<p>Waiting for the game to start.</p>"
        : '<p id="ready-status" role="status"></p>' +
          button("ready", '<span id="ready-label">Mark as ready</span>', "play", "gold")) +
      link("home", "Back to main menu");
  modal(
    "lobby",
    label,
    (qr
      ? '<div class="invite-card"><div>' + code + '<div class="scan">Scan to join</div></div>' + qr + "</div>"
      : code) +
      (url
        ? (qr ? "" : "<p>" + info + "</p>") +
          '<input id="invite" readonly aria-label="Invite link">' +
          inviteActions(
            hosted && !room.local && !debugRoom && !loopback && typeof navigator.share === "function",
          )
        : isHost && room.ready
          ? "<p>Share the game code with a friend.</p>"
          : isHost
            ? "<p>Invites are unavailable. You can still play.</p>"
            : "") +
      '<div class="lobby-team">' +
      nameField() +
      '<div id="players" role="status"></div></div>' +
      (isHost && !game && !debugRoom ? '<ul id="lobby-guests" aria-label="Guest readiness"></ul>' : "") +
      (__OPENGAME__ && isHost ? "<p>Your name can appear on the public leaderboard.</p>" : "") +
      (debugRoom && isHost && !game
        ? '<p id="debug-ready"></p>' + link("debug-add", "+ Add test player")
        : "") +
      actions,
  );
  updateTeam();
  const field = el("invite") as HTMLInputElement | null;
  if (field) {
    field.value = url;
    field.onclick = () => field.select();
  }
}
// A lone host can be a former guest. Solo controls always use player 1.
// Keep ownership of any placed defenses and shots still in flight.
function makeSolo(w: World) {
  const player = w.players[0];
  if (!player || player.id === 1) return;
  for (const entities of [w.walls, w.grenades, w.rockets]) {
    for (const item of entities) {
      if (item.who === player.id) item.who = 1;
      else if (item.who === 1) item.who = player.id;
    }
  }
  player.id = 1;
}
function resumeSolo(seat: ReturnSeat, world: World) {
  makeSolo(world);
  returning = seat;
  match = seat.match;
  soloTicket = seat.ticket;
  soloRun = Promise.resolve(soloTicket);
  exitAttempt = seat.exitAttempt ?? 0;
  if (ranked && soloTicket && exitAttempt) soloExit(soloTicket, exitAttempt);
  roster = [1];
  game = new Game([], 0, world);
  paused = seat.paused;
  enter();
  if (paused) pauseMenu();
}
function playerSeat(match: string): ReturnSeat {
  return {
    match,
    goal: goal || undefined,
    code: room?.code,
    key: room?.returnKey,
    paused,
    slot: controls.slot,
    sequence: prediction.sequence,
  };
}
function failed(reason: string) {
  if (returning?.world && !game && room?.host) {
    // Nobody else was in the room. Keep the full game even if a slow
    // refresh outlives the room, without claiming a new leaderboard run.
    closeRoom();
    resumeSolo(returning, returning.world);
    toast("The room closed. Continuing solo.");
    return;
  }
  if (view === "over" && game?.w.over) {
    closeRoom();
    const waiting = document.getElementById("rematch-wait");
    if (waiting) waiting.textContent = "The host left.";
    return;
  }
  const wasHost = host(),
    survivor = own(),
    replaced = reason === "replaced",
    expired = replaced && !!returning && !game,
    ended = reason === "closed" || (reason === "missing" && !!match);
  // Keep the private seat key through the prompt. The new host has the
  // confirmed fighter and inventory, even if this browser fell behind.
  const rejoin = replaced && wasHost && room?.returnKey && match ? playerSeat(match) : undefined;
  const retrySeat = returning && !game && (reason === "timeout" || reason === "network");
  if (replaced && room) retryCode = room.code;
  closeRoom();
  roster = [1];
  updateTeam();
  guestInputs.clear();
  prediction.reset();
  // A personal camera cannot become a solo game if the room disconnects.
  if (
    wasHost &&
    game &&
    !game.viewOnly &&
    reason !== "recovery" &&
    (!replaced || game.w.players.length === 1)
  ) {
    for (const p of game.w.players.slice()) if (p.id !== survivor) game.leave(p.id);
    makeSolo(game.w);
    syncMatchUrl();
    pauseMenu();
    toast("Couldn’t invite friends. Try again.");
    return;
  }
  game = null;
  paused = false;
  if (rejoin) returning = rejoin;
  else if (match && !retrySeat) {
    clearMatch();
    matchLocation(hosted);
  }
  const message = (
    title: string,
    detail: string,
    action = button(
      !retryCode && location.hash === "#debug" ? "debug" : "retry",
      "Try again",
      "restart",
      "gold",
    ),
  ) => modal("fail", title, "<p>" + detail + "</p>" + action + link("home", "Back to menu"));
  if (ended)
    return message(
      "Game ended",
      "No one is hosting this match anymore. Start a new game or ask for a new invite.",
      button("coop", "Play co-op", "team", "gold"),
    );
  if (expired)
    return message(
      "Your place expired",
      "Your character is no longer in this match. You can join as a new player with starting gear.",
      button("retry-new", "Join as new player", "team", "gold"),
    );
  if (replaced && wasHost)
    return message(
      "You’re no longer the host",
      rejoin
        ? `Your connection timed out. Rejoin within ${HOST_REJOIN_MS / 60_000}&nbsp;minutes to keep your character and gear.`
        : "Your connection timed out. You can rejoin your team as a guest.",
      button("retry", "Rejoin as guest", "team", "gold"),
    );
  if (replaced) return message("Connection lost", "Your place expired. Try again to rejoin your friends.");
  if (reason === "missing")
    return message(
      "Game not found",
      "Check the invite link or game code.",
      button("retry", "Try again", "restart", "gold") + button("host", "Create a new room", "team"),
    );
  if (reason === "full")
    return message("Game full", "There’s no room for another player yet. Try again when someone leaves.");
  if (reason === "version")
    return message("Game updated", "Refresh the page with your friends, then start a new game.");
  message(
    "Couldn’t connect",
    reason === "recovery"
      ? "Too many players disconnected to recover the battle. Start a new game to play again."
      : "Try again in a moment.",
  );
}
function playerChange(text: string) {
  // The roster is already up to date. Keep the invite in place while friends scan it.
  if (view === "lobby") return;
  if (active() && game?.w.wave === 0) hint(text, 1800);
  else toast(text);
}
// Keep the confirmed game in memory through a change of coordinator. The
// active simulation is frozen until the replacement links have a checkpoint.
function transfer(members?: number[]) {
  if (!room) return;
  guestInputs.clear();
  prediction.reset();
  arena.motion.reset();
  waiting = true;
  skip = false;
  if (game) debugRoom?.transfer();
  if (view !== "over")
    modal(
      "transfer",
      debugRoom ? "Host change" : "Reconnecting",
      (debugRoom
        ? "<p>Connecting to P" + room.leaderId + "…</p>"
        : "<p>Keeping your place in the game…</p>") + link("home", "Leave game"),
    );
  if (!members) return;
  const live = new Set([own(), ...members]);
  const retained = roster.filter((id) => live.has(id));
  for (const id of retained) live.delete(id);
  roster = [...retained, ...live];
  if (game && !game.w.over && !game.viewOnly && !room.regions.active) {
    for (const id of live) game.addPlayer(id);
    const keep = new Set(roster);
    for (const p of game.w.players.slice()) if (!keep.has(p.id)) game.leave(p.id);
  }
  room.names.restore(room.names.snapshot(), roster);
  room.names.set(own(), playerName, picker.preset);
}
function continueRoom(compact: boolean) {
  if (!room?.host) return;
  if (game?.viewOnly) return room.failure("recovery");
  waiting = false;
  if (!game) {
    // Lobby updates only carry a headcount. A guest promoted before
    // the first match hasn't received the host's area settings yet.
    if (room.regions.enabled) room.sharding = room.observeAreas = true;
    lobby();
    room.lobby(roster.length);
    return;
  }
  nextStep = performance.now() + 1000 / HZ;
  if (game.w.over) end();
  else if (paused) pauseMenu();
  else show("game");
  state(undefined, false, compact && !game.w.over);
}
function openRoom(asHost: boolean, code: string, debug = false, quick = false, seat?: ReturnSeat) {
  if (room && canManage() && asHost) {
    lobby();
    return;
  }
  closeRoom();
  retryCode = asHost ? "" : code;
  returning = seat;
  let converting = asHost && game && !game.w.over ? soloRun : undefined;
  if (document.getElementById("joining")) show("connect");
  else
    modal(
      "connect",
      seat ? "Rejoining game" : asHost ? "Creating game" : "Joining game",
      "<p>Connecting…</p>" + (game ? link("cancel", "Cancel") : link("home", "Back to main menu")),
    );
  room = new Room(asHost, code, {
    debug,
    ready: () => {
      if (debug && room && !room.debug) return room.failure("network");
      // Start the connection before preparing the guest's audio device.
      // Expired links never need it. A live guest is still in the lobby.
      if (room?.ready && !room.host) sound.prepareInviteAudio();
      if (room?.debug && !debugRoom) {
        debugRoom = new DebugRoom(room, arena, resizeGame, invite() || room.code, toast);
      }
      if (room?.host) room.names.set(own(), playerName, picker.preset);
      if (room?.host && room.ready && seat?.world) {
        const { world, paused: held } = seat;
        seat = undefined;
        if (room.id !== world.players[0].id || room.paths.size) return room.failure("replaced");
        roster = [room.id];
        paused = held;
        if (room.regions.enabled) {
          if (!room.regions.start(world, paused)) return room.failure("recovery");
          return preparing();
        }
        game = new Game([], 0, world);
        enter();
        if (paused) pauseMenu();
        return;
      }
      if (room?.host && room.ready && game && !game.w.over) syncMatchUrl();
      if (room?.host && room.ready && converting) {
        const pending = converting,
          hostRoom = room;
        converting = undefined;
        void pending.then((ticket) => {
          if (room === hostRoom && pending === soloRun) hostRoom.beginRun(ticket);
        });
      }
      if (room?.host && (view === "connect" || view === "lobby")) lobby(quick && view === "connect");
      if (room?.host && !room.ready) toast("New invitations are unavailable");
    },
    join: (id) => {
      if (!room?.play.host) {
        room?.setProfile(playerName, picker.preset);
        return;
      }
      if (game && !game.w.over && !game.addPlayer(id)) {
        room.reject(id);
        return;
      }
      roster.push(id);
      // Existing peers perform the same deterministic admission locally.
      // Only the new player needs the full world and cosmetic metadata.
      if (game) room?.play.broadcast({ type: "member", id, joined: true, path: room.pathFor(id) }, id);
      state(id);
      updateTeam();
      if (view !== "lobby") {
        // The guest sends its name when it receives the first snapshot.
        const joined = room;
        window.setTimeout(() => {
          if (room === joined && roster.includes(id)) playerChange(labelFor(id) + " joined");
        }, 400);
      }
    },
    leave: (id, name) => {
      if (!room?.play.host) {
        failed("closed");
        return;
      }
      roster = roster.filter((n) => n !== id);
      guestInputs.delete(id);
      if (game && !game.w.over) game.leave(id);
      if (game) room?.play.broadcast({ type: "member", id, joined: false });
      else room?.lobby(roster.length);
      updateTeam();
      if (game?.w.over) end();
      else playerChange((name || "P" + id) + " left");
    },
    // Current copies get priority. For a tie, favour a visible browser
    // with spare time to run the simulation and a short path to its peers.
    rank: () => {
      const capacity = !game || recentStepMs < 8 ? 4 : recentStepMs < 16 ? 2 : 0;
      const cores = navigator.hardwareConcurrency || 4;
      return 1 + (document.hidden ? 0 : 5) + capacity + (cores >= 8 ? 2 : cores >= 4 ? 1 : 0);
    },
    paused: () => paused,
    action: (event) => {
      if (!room) return;
      if (event === "switch" || event === "restore") {
        guestInputs.clear();
        prediction.reset();
        nextStep = performance.now() + 1000 / HZ;
        if (event === "restore" && game && room.host) {
          // The room owner's confirmed copy is the fallback checkpoint.
          // Reconcile any admission or departure still in flight.
          const keep = new Set(room.participants);
          roster = roster.filter((id) => keep.has(id));
          for (const id of keep)
            if (!roster.includes(id)) {
              roster.push(id);
              if (!game.w.over) game.addPlayer(id);
            }
          if (!game.w.over) for (const p of game.w.players.slice()) if (!keep.has(p.id)) game.leave(p.id);
          waiting = false;
          state(undefined, false, !game.w.over);
          if (game.w.over) end();
        }
      } else if (event === "friendly-on" || event === "friendly-off")
        setFriendlyFire(event === "friendly-on");
      else if (event === "skip") skip = true;
      else {
        paused = event === "pause";
        guestInputs.clear();
        nextStep = performance.now();
        room.play.broadcast({ type: "pause", value: paused });
        if (paused) pauseMenu();
        else show("game");
      }
    },
    regions: {
      screen: () => [canvas.width, canvas.height, prediction.widerView, bird.open],
      view: (frame, initial, ids, held) => {
        if (!room) return;
        const fresh = !game;
        const was = game?.w.wave ?? frame.w.wave;
        if (initial) {
          roster = ids;
          paused = held;
          guestInputs.clear();
          prediction.reset();
          arena.motion.reset();
          skip = waiting = false;
          nextStep = performance.now() + 1000 / HZ;
        }
        if (!game) game = new Game([], 0, frame.w);
        else if (!initial) arena.motion.capture(game.w.tick, game.w.players);
        game.display(frame.w, frame.events);
        minimap.tiles = frame.minimap;
        watchAt = frame.spectateIn ? frame.w.tick + frame.spectateIn : 0;
        watching = frame.watching?.id ?? 0;
        canCycle = !!frame.canCycle;
        if (initial && !game.w.over) {
          if (fresh) enter();
          else {
            updateTeam();
            if (view === "transfer" || view === "connect" || view === "lobby" || (view === "waiting" && !paused))
              show("game");
          }
          if (paused) pauseMenu();
        }
        arena.rescue.target = frame.rescue;
        effects(was, frame.ack);
        const me = frame.w.players.find((p) => p.id === own());
        if (me && !frame.w.over) prediction.reconcile(game, me, frame.ack, lastStep);
      },
      restore: (w, ids, held) => {
        const fresh = !game && !held && !w.over;
        roster = ids;
        game = new Game([], 0, w);
        waiting = skip = false;
        paused = held;
        guestInputs.clear();
        prediction.reset();
        arena.motion.reset();
        nextStep = performance.now() + 1000 / HZ;
        if (w.over) end();
        else if (fresh) enter();
        else if (paused) pauseMenu();
        else show("game");
        state();
      },
      member: (id, join) => {
        if (join && !roster.includes(id)) roster.push(id);
        if (!join) roster = roster.filter((n) => n !== id);
        updateTeam();
        playerChange(labelFor(id) + (join ? " joined" : " left"));
      },
      scores: (rows, final) => {
        matchRows = rows;
        if (!game) return;
        if (final) {
          game.w.over = true;
          game.w.wave = final.wave;
          game.w.kills = final.kills;
          game.w.tick = final.tick;
          end(true);
        } else updateScores();
      },
      pause: (held) => {
        if (!held) matchRows = undefined;
        paused = held;
        prediction.reset();
        nextStep = performance.now();
        if (!game) return;
        if (held) pauseMenu();
        else show("game");
      },
    },
    world: () => game?.w,
    transfer,
    resume: continueRoom,
    packet: receive,
    connection: updateTeam,
    fail: failed,
  });
  if (seat) {
    if (seat.key) room.reclaim(seat.key);
    room.match = match = seat.match;
    if (seat.world) room.departures.restore(seat.departures);
  } else if (asHost && game) room.match = match;
  room.splitAuthority = !__TEST__ || options.get("authority") !== "0";
  room.regions.enabled =
    !__TEST__ || (!__PREVIOUS__ && shards && room.splitAuthority && options.get("regions") !== "0");
  room.regions.policy.force = __TEST__ && options.get("regions") === "1";
  room.sharding = asHost && shards;
  room.observeAreas = asHost && (preview || shards);
}
function state(id?: number, start = false, reuse = false) {
  if (!room?.play.host || room.regions.active || game?.viewOnly) return;
  if (!game) return room.lobby(roster.length, id);
  if (!id) updateTeam();
  const msg: Packet = {
    type: "state",
    areaVersion: room.sharding ? 2 : room.observeAreas ? 1 : undefined,
    // Every browser can build the exact opening camp from the same seed.
    // Mid-wave joins and repairs still receive a complete authoritative world.
    startSeed: start ? game.w.seed : undefined,
    world: start || reuse ? null : game.w,
    checkpoint: reuse ? { tick: game.w.tick, hash: checkpointHash(game.w) } : undefined,
    roster,
    paused,
    paths: [...room.play.paths],
    names: room.names.snapshot(),
  };
  if (id) room.play.send(id, msg);
  else room.play.broadcast(msg);
}
function markOrder(order: Order) {
  const name = order.id === own() ? "You" : labelFor(order.id);
  teamOrders.add(order, name, performance.now());
  if (bird.open) bird.notify(order, name);
  else hint(name + " · " + order.kind + " " + zone(order.tile), 2300);
}
function receive(id: number, msg: Packet) {
  if (!room) return;
  if (msg.type === "mapOrder") {
    if (game && !game.w.over && !paused && roster.includes(msg.id)) markOrder(msg);
    return;
  }
  if (room.play.host) {
    if (!room.play.paths.has(id)) return;
    if (msg.type === "sync") state(id);
    if (msg.type === "input" && simulating()) {
      const c: Sample = cleanInput(msg.command);
      c.sample = msg.command.sample;
      c.area = msg.command.area;
      let stream = guestInputs.get(id);
      if (!stream) guestInputs.set(id, (stream = new InputBuffer()));
      stream.push(c, game!.w.tick);
      // Browsers throttle hidden page timers to as little as 1 Hz. Incoming
      // samples still arrive from visible players. Use them to wake the same
      // fixed clock, never to choose the tick rate or bypass its deadline.
      if (document.hidden && performance.now() >= nextStep) clock();
    }
    return;
  }
  if (msg.type === "lobby" && !game) {
    waiting = false;
    if (view === "lobby") updateTeam();
    else lobby();
    return;
  }
  if (msg.type === "state") {
    if (msg.checkpoint) {
      const verified = room.play.recover(game?.w, msg.roster, msg.checkpoint);
      if (!verified) return sync();
      msg.world = verified;
    }
    prediction.reset();
    arena.motion.reset();
    roster = msg.roster;
    paused = msg.paused;
    waiting = false;
    const fresh =
      msg.startSeed !== undefined ||
      !game ||
      game.w.over ||
      (msg.world?.seed !== game.w.seed && msg.world?.tick === 0);
    game =
      msg.startSeed !== undefined
        ? new Game(roster, msg.startSeed)
        : msg.world
          ? new Game([], 0, msg.world)
          : null;
    if (!game) {
      if (msg.preparing) return preparing();
      if (view === "lobby") updateTeam();
      else lobby();
      return;
    }
    if (game.w.over) {
      end();
      return;
    }
    if (fresh) enter();
    else updateTeam();
    if (paused) {
      if (view !== "waiting") pauseMenu();
      else friendlySwitch();
    } else if (view !== "pause") show("game");
  } else if (msg.type === "member") {
    if (msg.joined) {
      if (roster.includes(msg.id)) return;
      roster.push(msg.id);
      if (game && !game.w.over && !game.addPlayer(msg.id)) sync();
    } else {
      roster = roster.filter((id) => id !== msg.id);
      if (game && !game.w.over) game.leave(msg.id);
    }
    updateTeam();
    if (game?.w.over) end();
  } else if (msg.type === "pause" && game) {
    prediction.reset();
    paused = msg.value;
    nextStep = performance.now();
    if (paused) pauseMenu();
    else show("game");
  } else if (msg.type === "step" && game && !waiting) {
    if (game.viewOnly) return sync();
    if (game.w.tick + 1 !== msg.seq) {
      sync();
      return;
    }
    advance(msg.inputs, msg.skip, msg.ack, msg.moves);
    if (msg.hash !== undefined && checksum(game.w) !== msg.hash) {
      sync();
      return;
    }
    const me = game.w.players.find((p) => p.id === own());
    if (me && !game.w.over) prediction.reconcile(game, me, msg.ack, lastStep);
  }
}
function sync() {
  waiting = true;
  room?.play.send(1, { type: "sync" });
}
function readCommand() {
  const me = game?.w.players.find((p) => p.id === own());
  if (!game || !me?.health || !active() || platformPaused) return idle();
  return bird.open ? idle() : cleanInput(controls.read(me, game));
}
function sampleGuest() {
  if (!room || !game || waiting || paused || game.w.over) return;
  const me = game.w.players.find((p) => p.id === own());
  if (!me) return;
  const input =
    !platformPaused && !bird.open && active() && me.health
      ? cleanInput(controls.read(prediction.player ?? me, game))
      : idle();
  const command = prediction.sample(game, me, input, (e) => {
    arena.impact(e, me.id);
    sound.effect(e, me.id);
  });
  if (room.regions.active) room.regions.submit(command);
  else room.play.submit(areaOf(me), command);
}
function advance(inputs: Frame, early: boolean, ack?: number, moves?: Uint8Array) {
  if (!game) return;
  const was = game.w.wave;
  const battle = room?.play;
  if (battle?.observeAreas) battle.placement.routes.frame(battle, game.w, inputs);
  arena.motion.capture(game.w.tick, game.w.players);
  const started = room ? performance.now() : 0;
  const next = game.w.tick + 1;
  const turn =
    battle?.host && battle.sharding && !game.w.intermission
      ? battle.placement.shards.turn(next, battle.placement.routes.current(next), battle.term)
      : undefined;
  game.step(inputs, early, moves ?? turn?.orders);
  if (battle) {
    const done = performance.now();
    recentStepMs += (done - started - recentStepMs) * 0.1;
    if (battle.observeAreas) battle.placement.step(battle, game, done, done - started, ack);
  }
  effects(was, ack);
  return turn?.finish();
}
function effects(was: number, ack?: number) {
  if (!game) return;
  if (game.w.tick % 6 === 0 || was !== game.w.wave) updateMusic();
  if (game.w.wave > was) {
    announceWave(game.w.wave);
    if (game.w.wave > 1) {
      // A late release must not fire a newly refilled rocket.
      controls.finishWave();
      showReward(game.w.wave - 1, game.w.tick);
    }
  }
  lastStep = performance.now();
  const myId = own();
  if (!game.viewOnly && game.w.players.length > 1) {
    const me = game.w.players.find((p) => p.id === myId);
    arena.rescue.target = me?.health
      ? nearestRescue(
          game.w.players.filter((p) => !p.health),
          me.x,
          me.y,
        )
      : undefined;
  } else if (!game.viewOnly) arena.rescue.target = undefined;
  arena.beginEffects(game.w.players.length);
  let remoteSounds = 0;
  for (const e of game.viewOnly ? game.events : combatEffects(game.events)) {
    if (e.type === "barricade" && e.who !== myId) continue;
    if (e.who === myId && prediction.played(e, ack)) continue;
    const focus = watching && e.type === "fire" ? watching : myId;
    if ((e.who !== focus || e.gun === TURRET) && e.type !== "wave" && !arena.visible(e)) continue;
    arena.impact(e, focus);
    // Let the pickup or hit text take the space above the player.
    if (e.who === myId && e.armor) noticeUntil = 0;
    if (
      e.who === focus ||
      e.type === "wave" ||
      e.type === "windup" ||
      e.type === "crash" ||
      (!e.pellet && remoteSounds++ < 3)
    )
      sound.effect(e, focus);
    if (e.type === "pickup" && e.who === myId) {
      sawCrate = true;
      hintUntil = 0;
    }
    if (e.type === "error" && e.who === own()) hint(e.msg!);
  }
  if (!sawCrate && game.w.crates.length) {
    sawCrate = true;
    hint(
      controls.touch
        ? "Grab gold crates\nfor armor and defenses"
        : "Move near gold crates for armor, health, ammo, defenses and rapid fire",
      4000,
    );
  }
  if (game.w.over) end();
}
function stepHost() {
  if (!game || !simulating() || !orders() || (room && !room.play.canOrder)) return;
  const inputs: Frame = { [own()]: readCommand() };
  for (const [id, stream] of guestInputs) {
    const command = stream.take(game.w.tick);
    if (command) inputs[id] = command;
    else guestInputs.delete(id);
  }
  if (room) markFacingOnly(game.w, inputs);
  const early = skip;
  skip = false;
  const moves = advance(inputs, early);
  room?.play.broadcast({
    type: "step",
    seq: game.w.tick,
    inputs,
    moves,
    skip: early,
    hash: game.w.tick % 60 === 0 ? checksum(game.w) : undefined,
  });
  if (game.w.over) room?.play.flush();
}
const tickLength = 1000 / HZ;
function clock() {
  if (!game || paused || game.w.over) return;
  const now = performance.now();
  if (!orders()) {
    // Sampling never waits for a round trip or replays a burst after tab sleep.
    if (now >= nextStep) {
      sampleGuest();
      nextStep =
        room?.regions.active && now - nextStep >= tickLength
          ? now + tickLength / 5
          : Math.max(now, nextStep + tickLength);
    }
    return;
  }
  if (!simulating()) return;
  if (now - nextStep > tickLength * 5) nextStep = now;
  while (nextStep <= now) {
    stepHost();
    nextStep += tickLength;
  }
}
function setText(id: string, text: string | number) {
  if (el(id).textContent !== String(text)) el(id).textContent = String(text);
}
const armorMeter = el("armor");
const armorPlates = ARMOR_CRATES.map(() => {
  const plate = document.createElement("span");
  plate.append(document.createElement("b"));
  el("armor-plates").append(plate);
  return plate;
});
function showArmor(p: Player) {
  if (!p.health || p.armor === undefined) {
    if (!armorMeter.hidden) armorMeter.hidden = true;
    return;
  }
  const level = armorLevel(p.looted);
  const capacity = level * ARMOR_PLATE;
  const points = p.armor + "/" + capacity;
  if (!armorMeter.hidden && el("armor-points").textContent === points) return;
  armorMeter.hidden = false;
  setText("armor-points", points);
  armorMeter.setAttribute("aria-valuenow", String(p.armor));
  armorMeter.setAttribute("aria-valuemax", String(capacity));
  armorMeter.setAttribute("aria-valuetext", `Level ${level}, ${p.armor} of ${capacity} armor`);
  for (const [i, plate] of armorPlates.entries()) {
    plate.classList.toggle("locked", i >= level);
    const fill = Math.max(0, Math.min(1, p.armor / ARMOR_PLATE - i));
    (plate.firstElementChild as HTMLElement).style.width = fill * 100 + "%";
  }
}
function crateHint(p: Player, touch: boolean) {
  const rapid = "Rapid fire  ·  " + Math.ceil(p.rapid! / HZ) + "s";
  const next = ARMOR_CRATES[armorLevel(p.looted)];
  if (!next) return rapid;
  const left = next - p.looted;
  return rapid + (touch ? "\n" : "   /   ") + "Armor up in " + left + (left === 1 ? " crate" : " crates");
}
function removalReason(plan: Plan) {
  if (plan.existing?.hp === equipment[plan.kind].hp) return "Supply full";
  return plan.kind === TURRET ? "Damaged turret" : "Damaged wall";
}
function buildHint(player: Player) {
  const touch = bar ? bar.touch : controls.touch;
  if (controls.salvage) {
    if (bar?.pad.active) return "Aim at a defense and press RT";
    return touch ? "Tap a defense to salvage" : "Click a defense to salvage";
  }
  const wall = equipment[controls.wall];
  if (controls.wall === TURRET && !player.turrets)
    return touch ? "Find a turret\nin a gold crate" : "Find a turret in a gold crate";
  if (!player[wall.stock])
    return touch ? "Switch defenses\nor salvage one" : "Switch defenses or salvage one";
  if (touch && controls.wall === TURRET) return "Tap to place behind\na barricade";
  if (touch) return bar ? "Tap to place\nHold and drag for a row" : "Tap to place · Hold to build a row";
  const gun = equipment[controls.gun];
  const ammo = "stock" in gun ? gun.name + " " + ammoText(player[gun.stock], gun.capacity) : "";
  const tip = "tip" in wall ? wall.tip : "";
  return ammo && tip ? ammo + "   ·   " + tip : ammo || tip;
}
function touchHint(player: Player, plan?: Plan) {
  if (controls.build) {
    if (!plan) return buildHint(player);
    if (plan.recover === false) return removalReason(plan) + "\nRelease to remove";
    if (plan.existing && !plan.error && !controls.salvage && !controls.drawing)
      return "Release to repair\nUses 1 " + equipment[plan.kind].name.toLowerCase();
    if (bar && controls.aiming === "stick") {
      const action = controls.salvage ? "salvage" : "place";
      return plan.error ?? "Release to " + action + "\nCenter to cancel";
    }
    if (controls.salvage) return plan.error ?? "Release to salvage";
    if (controls.drawing) {
      if (plan.error && (!plan.existing || plan.existing.fuse)) return plan.error;
      return "Drag to build · Lift to stop";
    }
    if (controls.rowReady && !plan.error && !plan.existing) return "Drag for a row · Lift for one";
    return plan.error ?? "Release to place";
  }
  if (controls.slot === GRENADE) {
    if (controls.aiming === "ground") return "Release to throw";
    return controls.aiming ? "Release to throw  ·  Center to cancel" : "Tap ground or drag the right stick";
  }
  if (controls.slot === LAUNCHER) {
    if (controls.aiming === "ground") return "Release to fire";
    return controls.aiming ? "Release to fire  ·  Center to cancel" : "Tap ground or drag the right stick";
  }
  // Teach the pull-and-release gesture for the first two waves after unlock.
  if (controls.slot === BAZOOKA && controls.cleared < equipment[BAZOOKA].after + 2)
    return controls.aiming ? "Release to fire  ·  Center to cancel" : "Drag right stick  ·  Release to fire";
  return "";
}
function openingHint() {
  if (bar?.pad.active) return debugRoom && canManage() ? "Hold LT to build · A to start" : "Hold LT to build";
  if (controls.touch) return bar ? "Tap arrows to switch\nTap weapon for wheel" : "Tap the hammer to build";
  return "Right-click or press B to build";
}
function hud(w: World, now: number, aimY = 0, plan?: Plan) {
  if (preview && view === "game") showPreview(room?.placement.latest);
  const role = roles(own());
  if (role !== lastRole) {
    const badge = el("your-role");
    badge.innerHTML = roleIcon(role);
    badge.title = badge.firstElementChild?.getAttribute("aria-label") ?? "";
    lastRole = role;
  }
  const player = w.players.find((p) => p.id === own()) ?? w.players[0];
  const previous = controls.slot,
    previousGun = controls.gun;
  if (controls.sync(player, cleared(w))) {
    guide();
    if ((previous === GRENADE && !player.grenades) || previousGun !== controls.gun) {
      const empty =
        previous === GRENADE && !player.grenades ? "Out of grenades" : equipment[previousGun].name + " empty";
      hint(empty + "  /  Switched to " + equipment[controls.gun].name, 1900);
    }
  }
  if (w.tick >= rewardUntil || (controls.build && controls.aiming === "ground")) reward.hidden = true;
  const repair =
    plan?.existing &&
    !controls.salvage &&
    !controls.drawing &&
    !plan.existing.fuse &&
    plan.kind !== SNARE &&
    plan.existing.hp < equipment[plan.kind].hp
      ? plan
      : undefined;
  supply(player, repair, plan?.recover === false);
  setText("hp", player.health || "Down");
  showArmor(player);
  setText("kills", w.kills);
  el("friendly-badge").hidden = !w.friendlyFire;
  const pct = player.health + "%";
  const hp = el("health").firstElementChild as HTMLElement;
  if (hp.style.width !== pct) hp.style.width = pct;
  const opening = !w.wave || (w.wave === 1 && w.tick < 8 * HZ);
  el("hud").classList.toggle("opening", opening);
  el("hud").classList.toggle("build-time", !!w.intermission);
  setText("number", w.intermission ? "Build time" : "Wave " + String(w.wave || 1).padStart(2, "0"));
  if (w.intermission) el("wave").style.setProperty("--remaining", String(w.intermission / DEBUG_BUILD_TICKS));
  const seconds = Math.ceil(w.intermission / HZ);
  const countdown =
    debugRoom && seconds >= 60
      ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
      : seconds + "s";
  // The room roster is ready one frame before the first spawn count.
  const left = w.wave ? w.zombies.length + w.spawning : waveBudget(1, roster.length);
  setText("left", w.intermission ? "Wave " + (w.wave + 1) + " in " + countdown : left + " left");
  if (healthLabels.size)
    for (const p of w.players) {
      const label = healthLabels.get(p.id);
      if (!label) continue;
      const hp = p.health ? " " + p.health + " HP" : " Down";
      if (label.textContent !== hp) label.textContent = hp;
    }
  el("skip").hidden = !w.intermission || !canManage() || !active();
  setText("skip-label", "Start wave " + (w.wave + 1));
  if (room && active() && now - lastStep > 1500) {
    noticeUntil = 0;
    setText("notice", "Reconnecting…");
  } else if (now > noticeUntil) setText("notice", "");
  if (!player.health) return;
  if (bar?.picking) {
    if (now > hintUntil)
      setText(
        "hint",
        bar.wheel.open
          ? ""
          : bar.pad.active
            ? "RT to mark · B to cancel"
            : bar.touch
              ? controls.markerAim
                ? "Release to mark · Center to cancel"
                : "Tap to mark a spot\nOnly you can see it"
              : "Choose a spot · Only you can see it",
      );
    return;
  }
  const touch = bar ? bar.touch : controls.touch;
  const gesture = touch ? touchHint(player, plan) : "";
  if (controls.touch) {
    const aiming = !!gesture && !!controls.aiming;
    if (aiming) hintUntil = 0;
    el("hint").classList.toggle("build-idle", controls.build && !aiming && now > hintUntil && !!reward.hidden);
    el("hint").classList.toggle("aim-up", aiming && aimY < 0);
    el("hint").classList.toggle("aim-down", aiming && aimY > 0);
  }
  if (gesture && now > hintUntil) setText("hint", gesture);
  else if (repair && now > hintUntil)
    setText("hint", repair.error ?? "Repair uses 1 " + equipment[repair.kind].name.toLowerCase());
  else if (plan?.recover === false && now > hintUntil)
    setText("hint", removalReason(plan) + " · Remove only");
  else if (now > hintUntil)
    setText(
      "hint",
      player.rapid
        ? crateHint(player, touch)
        : controls.build
          ? buildHint(player)
          : opening
            ? openingHint()
            : "",
    );
}
function paint(now: number) {
  debugRoom?.update(now, game?.w);
  if (bar && !platformPaused) bar.poll(now);
  if (game && !el("arena").hidden && game.w.players.length) {
    // A busy browser can put timers behind a paint. Give due area
    // controls a chance to affect this frame. Both paths use the same
    // deadline, so a high refresh rate never adds extra moves.
    if (room?.regions.active && now >= nextStep) clock();
    const player = game.w.players.find((p) => p.id === own()) ?? game.w.players[0];
    const target = spectator(game.w, player);
    const predicted = player.health && active() ? prediction.visual(now) : undefined;
    const local = predicted ?? player;
    const command = !platformPaused && !bird.open && player.health ? controls.read(local) : idle();
    // The preview and the text above the player's thumb share one placement check.
    const { touch, salvage, aiming } = controls;
    const plan =
      !bird.open && controls.build && !bar?.picking && active() && local.health && (!touch || aiming || bar?.pad.active)
        ? game.plan(local, { ...command, action: salvage ? 2 : 1 })
        : undefined;
    arena.draw(
      game,
      own(),
      command,
      {
        touch: touch && !bar?.pad.active,
        salvage,
        picking: bar?.picking,
        controller: bar?.pad.active,
        targeting: !!aiming,
        magnify: aiming === "ground",
        drawing: controls.drawing,
        plan,
        watching: target,
      },
      now,
      Math.max(0, (now - lastStep) / tickLength),
      !active(),
      pathFor,
      debugRoom ? debugLabel : labelFor,
      predicted,
      !orders(),
      roles,
      presetFor,
    );
    sound.setFlame(document.hidden ? 0 : arena.flameVolume);
    if (view === "game") {
      teamOrders.draw(now, arena);
      if (bird.open) bird.draw(now, game, minimap.tiles, local);
      else minimap.draw(now, game, local, target ?? local);
    }
    bar?.draw(now, local);
    hud(game.w, now, command.ay, plan);
  }
  requestAnimationFrame(paint);
}
function mix(name = "") {
  return (
    '<div class="mix">' +
    name +
    '<button data-act="music"></button><input id="music-volume" type="range" min="0" max="100" aria-label="Music volume"><output for="music-volume"></output>' +
    '<button data-act="audio"></button><input id="effects-volume" type="range" min="0" max="100" aria-label="Sound effects volume"><output for="effects-volume"></output></div>'
  );
}
function bindVolume(id: string, value: number, setVolume: (value: number) => void) {
  const slider = el(id) as HTMLInputElement;
  const output = slider.nextElementSibling!;
  const display = () => {
    const percent = slider.value + "%";
    slider.style.setProperty("--volume", percent);
    slider.setAttribute("aria-valuetext", percent);
    output.textContent = percent;
  };
  slider.valueAsNumber = value;
  display();
  slider.oninput = () => {
    setVolume(slider.valueAsNumber);
    display();
  };
  if (id === "effects-volume") {
    slider.onchange = () => {
      // Changing the level can be the first gesture after reloading a paused game.
      sound.unlock();
      sound.select();
    };
  }
}
function audioButtons() {
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    '[data-act="audio"], [data-act="music"]',
  )) {
    const music = button.dataset.act === "music";
    const muted = music ? sound.musicMuted : sound.muted;
    const label = music ? "Music" : "Sound effects";
    button.title = (muted ? "Unmute " : "Mute ") + label.toLowerCase();
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(!muted));
    button.innerHTML = icon(music ? "music" : muted ? "mute" : "sound");
    if (button.closest(".mix")) button.append((music ? "Music" : "Effects") + (muted ? " off" : " on"));
  }
}
// A guide or ranking opened from a challenge must still be a shareable
// menu link. Back returns to the original challenge.
function menuLink(hash: string) {
  return goal ? "/" + hash : hash;
}
async function action(act: string) {
  if (act !== "audio" && act !== "music") {
    sound.unlock();
    sound.select();
  }
  const owner = manager();
  if (act.startsWith("area-") && view === "placement" && owner?.regions.report)
    return selectRegion(owner.regions.report, act.slice(5));
  switch (act) {
    case "watch-prev":
    case "watch-next":
      cycleTeammate(act === "watch-prev" ? -1 : 1);
      break;
    case "solo":
    case "restart":
    case "start":
      start();
      break;
    case "help":
      how();
      break;
    case "leaderboard":
      history.pushState({ fromMenu: true }, "", menuLink("#leaderboard"));
      followLocation();
      break;
    case "scores-retry":
      void leaderboard(el("scores"), ranked, savingScore);
      break;
    case "field":
      history.pushState({ fromMenu: true }, "", menuLink("#guide"));
      followLocation();
      break;
    case "scores-close":
    case "field-close":
      if (history.state?.fromMenu) history.back();
      else {
        home();
        el("home")
          .querySelector<HTMLElement>(
            act === "scores-close" ? '[data-act="leaderboard"]' : '[data-act="field"]',
          )
          ?.focus();
      }
      break;
    case "home":
      cancelExit();
      leaveRun(false);
      home();
      break;
    case "back":
      if (returnTo === "pause") pauseMenu();
      else show("home");
      break;
    case "friendly": {
      if (!game || !paused || !canManage() || view !== "pause") return;
      if (owner && !owner.canOrder) return toast("Reconnecting…");
      const enabled = !game.w.friendlyFire;
      const command = enabled ? "friendly-on" : "friendly-off";
      if (owner?.regions.admin(command) || owner?.authority.admin(command)) return;
      if (!debugRoom) setFriendlyFire(enabled);
      break;
    }
    case "pause":
      pauseMenu();
      break;
    case "placement":
      if ((preview || debugRoom) && paused && owner?.regions.running) {
        owner.regions.inspect((data) => {
          if (!paused || view !== "pause") return;
          if (!data) return toast("Waiting for area updates");
          modal(
            "placement",
            "Area map",
            regionMap(data) + button("report", "Save report", "", "gold") + link("pause", "Back to pause"),
          );
        });
        break;
      }
      if (preview && paused && room?.host && room.authority.active) {
        room.authority.inspect((data) => {
          if (!paused || view !== "pause") return;
          if (!data) return toast("Area map is warming up");
          modal(
            "placement",
            "Area map",
            liveMap(data) + button("report", "Save report", "", "gold") + link("pause", "Back to pause"),
          );
        });
        break;
      }
      if (preview && paused && room?.host && room.placement.latest) {
        modal(
          "placement",
          "Area map",
          mapView(room.placement.latest, room.placement) +
            button("report", "Save report", "", "gold") +
            link("pause", "Back to pause"),
        );
      }
      break;
    case "report":
      if (
        (preview || debugRoom) &&
        owner &&
        (owner.placement.latest || owner.authority.report || owner.regions.report)
      )
        saveReport(owner.placement, owner.regions.report ?? owner.authority.report);
      break;
    case "resume":
      resume();
      break;
    case "coop":
      if (location.hash === "#debug") history.replaceState(null, "", location.pathname + location.search);
      coop();
      break;
    case "host":
      openRoom(true, roomCode());
      break;
    case "debug":
      if (location.hash !== "#debug") history.pushState(null, "", menuLink("#debug"));
      linkedMenu("debug");
      break;
    case "debug-quick":
    case "debug-host":
      openRoom(true, roomCode(), true, act === "debug-quick");
      break;
    case "debug-add":
      debugRoom?.add();
      break;
    case "ready":
      if (view === "lobby" && !game) room?.markReady();
      break;
    case "join": {
      const code = (el("join-code") as HTMLInputElement).value.trim().toUpperCase();
      if (!/^[A-Z2-9]{6}$/.test(code)) {
        toast("Enter the six-character game code");
        return;
      }
      openRoom(false, code);
      break;
    }
    case "share-room":
    case "copy": {
      const field = el("invite") as HTMLInputElement;
      const label = el("copy-label");
      if (act === "share-room") {
        const shared = await offerShare({
          title: "Join my camp in Block & Horde",
          text: "I need backup! Help me hold the barricades against the zombies.",
          url: field.value,
        });
        if (shared || !field.isConnected) break;
      }
      let copied = true;
      try {
        await navigator.clipboard.writeText(field.value);
      } catch {
        if (!field.isConnected) break;
        field.select();
        copied = document.execCommand("copy");
      }
      if (!label.isConnected) break;
      // Keep the QR clear even when copying an invite during a game.
      const compact = !!label.closest(".invite-actions");
      label.textContent = copied ? "Link copied!" : compact ? "Link selected" : "Copy selected link";
      clearTimeout(copyTimer);
      copyTimer = window.setTimeout(
        () => (label.textContent = compact ? "Copy link" : "Copy invite link"),
        2400,
      );
      break;
    }
    case "challenge":
    case "score": {
      if (!game?.w.over) return;
      const { wave, kills, tick, peak } = game.w;
      let text =
        "Block & Horde — Wave " +
        wave +
        " · " +
        kills +
        " kills · " +
        Math.floor(tick / HZ) +
        "s · " +
        peak +
        (peak === 1 ? " player" : " players") +
        " in the final wave";
      if (act === "challenge") {
        const url = new URL("/beat/" + wave, location.origin).href;
        const message =
          (peak === 1 ? "I" : "We") + " reached wave " + wave + " in Block & Horde. Can you last longer?";
        if (await offerShare({ title: challengeTitle(wave), text: message, url })) break;
        text = message + " " + url;
      }
      try {
        await navigator.clipboard.writeText(text);
        toast(act === "challenge" ? "Challenge link copied!" : "Result copied");
      } catch {
        // Keep both actions usable if a browser blocks clipboard access.
        const row = el("panel").querySelector(".result");
        if (!row) break;
        let out = row.querySelector<HTMLInputElement>(".share-copy");
        if (!out) {
          out = document.createElement("input");
          out.className = "share-copy";
          out.readOnly = true;
          row.prepend(out);
        }
        out.setAttribute("aria-label", act === "challenge" ? "Challenge link" : "Game result");
        out.value = text;
        out.focus();
        out.select();
      }
      break;
    }
    case "cancel":
      closeRoom();
      syncMatchUrl();
      pauseMenu();
      break;
    case "retry":
    case "retry-new":
      if (retryCode) openRoom(false, retryCode, false, false, returning);
      else openRoom(true, roomCode());
      if (act === "retry-new") room?.markReady();
      break;
    case "skip":
      if (
        game?.w.intermission &&
        canManage() &&
        !owner?.regions.admin("skip") &&
        !owner?.authority.admin("skip")
      )
        skip = true;
      break;
    case "survivor":
      picker.open();
      break;
    case "volume":
      modal("volume", "Volume", close("volume-close") + mix() + button("volume-close", "Done", "", "gold"));
      break;
    case "volume-close":
      show("home");
      el("volume").focus();
      break;
    case "audio":
      sound.toggle();
      audioButtons();
      break;
    case "music":
      sound.toggleMusic();
      audioButtons();
      break;
    case "screen":
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        toast("Fullscreen is unavailable here");
      }
      break;
    case "build":
      controls.toggle();
      guide();
      break;
    case "salvage":
      controls.toggleSalvage();
      guide();
      break;
  }
}
document.addEventListener("keydown", (e) => {
  keepPanelFocus(e);
  if (e.repeat) return;
  if (
    down &&
    active() &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    (e.code === "ArrowLeft" || e.code === "ArrowRight")
  ) {
    e.preventDefault();
    cycleTeammate(e.code === "ArrowLeft" ? -1 : 1);
    return;
  }
  if (!e.shiftKey && e.code === "F8" && debugRoom && view === "game") {
    e.preventDefault();
    debugRoom.togglePanel();
    return;
  }
  if (e.shiftKey && e.code === "F8" && view === "game" && room?.host && room.observeAreas) {
    e.preventDefault();
    preview = !preview;
    if (!preview) showPreview();
    return;
  }
  if (e.key === "Escape") {
    if (canPlay() && bar?.cancel()) return;
    if (canPlay() && controls.build) {
      controls.toggle();
      guide();
    } else if (view === "game") pauseMenu();
    else if (view === "pause") resume();
    else if (view === "placement") pauseMenu();
    else if (view === "help") void action("back");
    else if (view === "volume") void action("volume-close");
    else if (view === "field") void action("field-close");
    else if (view === "leaderboard") void action("scores-close");
    else if (view === "lobby" && game) pauseMenu();
    else if (view === "connect" && game) void action("cancel");
    else if (["coop", "debug", "lobby", "connect", "fail"].includes(view)) home();
  }
  if (e.key === "Enter" && !document.activeElement?.matches("button, a")) {
    if (view === "home") void action("solo");
    else if (view === "coop") void action("join");
    else if (view === "game") void action("skip");
  }
});
document.addEventListener("click", (e) => {
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-act]");
  if (!target) return;
  if (view === "game") target.blur();
  void action(target.dataset.act!);
});
document.addEventListener("fullscreenchange", () => {
  el("screen").innerHTML = icon(document.fullscreenElement ? "shrink" : "expand");
  el("screen").setAttribute("aria-label", document.fullscreenElement ? "Exit fullscreen" : "Fullscreen");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) controls.clear();
  if (document.hidden && active() && !room) pauseMenu();
  updateMusic();
  if (!document.hidden) {
    nextStep = performance.now();
    arena.last = 0;
  }
});
function resizeGame() {
  // The sticks and ground preview were measured against the old viewport.
  controls.clear();
  arena.resize();
}
window.addEventListener("resize", resizeGame);
// Only save on departure. Active multiplayer rooms already have peers
// holding the world. The tab keeps just its seat and input position.
function saveForReload() {
  if (!match || debugRoom || game?.w.over) return false;
  if (returning && !game) return keepSeat(returning);
  const seat = playerSeat(match);
  // An offline file can own a local room without a signaling service.
  if (room && !seat.key && !(room.local && room.host && !room.hasTeammates && location.protocol === "file:"))
    return false;
  let world: World | undefined;
  if (!room || (room.host && !room.hasTeammates)) {
    if (game && !game.viewOnly) world = game.w;
    else world = room?.regions.soloWorld();
    if (!world || world.players.length !== 1 || world.over) return false;
  }
  return keepSeat({
    ...seat,
    world,
    departures: world ? room?.departures.snapshot() : undefined,
    ticket: soloTicket,
    exitAttempt: room ? undefined : exitAttempt,
  });
}
window.addEventListener("pagehide", () => {
  controls.clear();
  sound.updateMusic(null, own(), true);
  let refresh = false;
  try {
    if (!undoExit) leaveRun(true);
    undoExit = undefined;
    refresh = saveForReload();
  } catch {
    // Never leave stale state behind if an in-progress transfer had no
    // complete world to save.
    forgetSeat();
  } finally {
    closeRoom(refresh);
  }
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && match && !game?.w.over) {
    // A cached page has already closed its connections on pagehide.
    game = null;
    show("home");
    followLocation();
  }
  updateMusic();
});

embers();
el("home").insertAdjacentHTML("afterend", versionLabel);
audioButtons();
el("screen").hidden = __OPENGAME__ || !document.fullscreenEnabled;
function followLocation(inviteCode?: string) {
  if (game || room) return;
  const challenge = hosted && challengeWave(location.hash || location.pathname);
  if (challenge) {
    goal = challenge;
    labelChallenge(goal);
    // Keep the address copyable. Starting a run replaces it with a match URL.
    history.replaceState(null, "", "/beat/" + goal);
  }
  if (!__OPENGAME__ && location.hash === "#debug" && location.protocol !== "file:")
    return linkedMenu("debug");
  if (view === "debug") show("home");
  if (location.hash === "#leaderboard") return linkedMenu("leaderboard");
  if (view === "leaderboard") {
    show("home");
    el("home").querySelector<HTMLElement>('[data-act="leaderboard"]')?.focus();
  }
  if ((view === "home" || view === "field") && /^#guide(\/|$)/.test(location.hash))
    return linkedMenu("field");
  if (view === "field") {
    show("home");
    el("home").querySelector<HTMLElement>('[data-act="field"]')?.focus();
  }
  if (view !== "home" && view !== "coop") return;
  const params = new URLSearchParams(location.hash.slice(1));
  // A page restored from browser history may already have the public
  // invite path, without going through the invite redirect again.
  const path = hosted ? /^\/join\/([A-Z2-9]{6})\/?$/i.exec(location.pathname)?.[1] : undefined;
  const invitation = (params.get("room") ?? path ?? inviteCode)?.toUpperCase();
  const id = params.get("match");
  if (invitation && !/^[A-Z2-9]{6}$/.test(invitation)) return;
  if (invitation && validMatch(id) && playedHere(id, invitation)) match = id;
  const seat = validMatch(id) ? takeSeat(id, invitation) : undefined;
  if (hosted && seat?.goal) goal = seat.goal;
  if (!invitation) {
    if (seat?.world) {
      resumeSolo(seat, seat.world);
    } else if (params.has("match")) {
      home();
      toast("This solo game is no longer available in this tab.");
    }
    return;
  }
  matchLocation(hosted, validMatch(id) ? id : undefined, invitation);
  // Reclaimed seats can go straight back to the arena without a ready event.
  if (seat) sound.prepareInviteAudio();
  openRoom(!!seat?.world, invitation, false, false, seat);
}
// Back and Forward can also change the path between /beat/N and /#guide.
// A hashchange listener alone misses transitions that change the path.
window.addEventListener("popstate", () => followLocation());
if (
  initial.view &&
  (initial.hash === location.hash || (initial.view === "field" && /^#guide(\/|$)/.test(location.hash)))
) {
  // Keep the actual menu, including focus, selection and any rankings in flight.
  show(initial.view);
  if (initial.view === "debug") bindDebug();
} else if (document.getElementById("joining") && /^#room=[A-Z2-9]{6}$/i.test(location.hash)) {
  // Keep the lobby and its cancel link in place through the first connection.
  followLocation();
} else {
  show("home");
  followLocation();
}
if (__OPENGAME__ && platformReady) {
  // The host can load the frame behind a poster. Keep solo playable without
  // a network connection, and never let a late invite interrupt a match.
  const links = document.querySelector<HTMLElement>(".story-links")!;
  links.hidden = true;
  sound.setHostMuted(true);
  og.player.onChange(({ handle }) => {
    if (editedName) return;
    setPlayerName(cleanName(handle));
  });
  void platformReady.then(() => {
    const updateMute = () => sound.setHostMuted(platformPaused || og.audio.muted);
    og.audio.onHostMute(updateMute);
    og.onPause((held) => {
      platformPaused = held;
      if (held) {
        controls.clear();
        if (active() && !room) pauseMenu();
      }
      updateMute();
    });
    if (og.capabilities.includes("external-links")) {
      for (const link of links.querySelectorAll<HTMLAnchorElement>("[data-external]")) {
        link.onclick = async (event) => {
          event.preventDefault();
          const result = await og.openLink(link.dataset.external!);
          if (!result.ok && result.error !== "cancelled") toast(result.reason ?? "Couldn’t open link");
        };
      }
      links.hidden = false;
    }
    if (og.invite.code && !location.hash && view === "home") followLocation(og.invite.code);
    requestAnimationFrame(() => og.ready());
  });
}
requestAnimationFrame(paint);
if (__TEST__) {
  Object.assign(window, {
    lab: {
      get game() {
        return game;
      },
      get view() {
        return view;
      },
      get room() {
        return room;
      },
      get checksum() {
        return game && checksum(game.w);
      },
      controls,
      arena,
      prediction,
      snapshot: state,
      launch: start,
      step: stepHost,
    },
  });
}
