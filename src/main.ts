import { renderSVG } from "uqr";
import { marque, decorate, embers, icon } from "./art.ts";
import {
  Game,
  CLEAR_PLANKS,
  CRATE_TICKS,
  GRENADE,
  HZ,
  KILLS_PER_PLANK,
  OPENING_TICKS,
  REVIVE_TICKS,
  PISTOL,
  PLANKS_PER_PLAYER,
  PULSE,
  RAPID_TICKS,
  checksum,
  checkpointHash,
  cleared,
  cleanInput,
  equipment,
  idle,
  isSlot,
  isStructure,
  plankLimit,
  variants,
  type Frame,
  type World,
  type Player,
  type Slot,
} from "./game.ts";
import { InputBuffer } from "./input-buffer.ts";
import { areaOf } from "./area-address.ts";
import { mapView, saveReport, showPreview } from "./placement-view.ts";
import { Prediction } from "./prediction.ts";
import { markFacingOnly, type Sample } from "./wire.ts";
import { Arena } from "./render.ts";
import { fieldGuide } from "./field-guide.ts";
import { Controls } from "./controls.ts";
import { Room, roomCode, type Packet } from "./room.ts";
import { badges } from "./connection.ts";
import { cleanName, NAME_LIMIT } from "./names.ts";
import * as sound from "./audio.ts";

declare const __TEST__: boolean;
declare const __HOSTED__: boolean;
const hosted = typeof __HOSTED__ !== "undefined" && __HOSTED__ && location.protocol !== "file:";
let preview = new URLSearchParams(location.search).get("placement") === "1";
const el = (id: string) => document.getElementById(id)!;
const homeTitle = document.title;
const canvas = el("arena") as HTMLCanvasElement;
const arena = new Arena(canvas);
const controls = new Controls(arena, active, guide);
const hotkey = (index: number) => String((index + 1) % 10);
const slots = equipment.map((item, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.slot = String(index);
  button.hidden = item.after > 0;
  button.title = item.name + ("tip" in item ? " · " + item.tip : "");
  button.setAttribute("aria-label", item.name);
  button.setAttribute("aria-keyshortcuts", hotkey(index));
  button.innerHTML = "<span>" + hotkey(index) + "</span>" + icon(item.icon);
  if (index === GRENADE) {
    button.innerHTML += '<b id="grenade-count"></b>';
    button.setAttribute("aria-keyshortcuts", "5 G");
  }
  button.onclick = () => {
    if (!active() || !isSlot(index)) return;
    controls.select(index);
    sound.unlock();
    sound.select();
    guide();
    canvas.focus({ preventScroll: true });
  };
  el("slots").append(button);
  return button;
});
let rewardSlot = -1;
const reward = el("unlock");
reward.onclick = () => slots[rewardSlot]?.click();
function showReward(wave: number) {
  rewardSlot = equipment.findIndex((item) => item.after === wave);
  if (!isSlot(rewardSlot)) return;
  const item = equipment[rewardSlot];
  if (!("tip" in item)) return;
  reward.innerHTML =
    icon(item.icon) +
    "<span><small>Unlocked</small> " +
    item.name +
    "<em>" +
    item.tip +
    "</em></span>" +
    (controls.touch ? "" : "<kbd>" + hotkey(rewardSlot) + "</kbd>");
  reward.hidden = false;
  sound.reward();
}
const guestInputs = new Map<number, InputBuffer>();
const prediction = new Prediction();
let game: Game | null = null,
  room: Room | null = null;
let roster = [1],
  paused = false,
  sawCrate = false,
  skip = false,
  waiting = false;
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
const pathFor = (id: number) => room?.pathFor(id) ?? "direct";
const labelFor = (id: number) => room?.names.label(id) || (id === own() ? "YOU" : "P" + id);
let playerName = cleanName(sound.saved("name"));
const nameField =
  '<label class="nickname"><span>Name</span><input id="player-name" aria-label="Player name" placeholder="Optional" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" maxlength="' +
  NAME_LIMIT +
  '"></label>';

function bindNameField() {
  const field = document.getElementById("player-name") as HTMLInputElement | null;
  if (!field) return;
  field.value = playerName;
  let timer = 0;
  const commit = () => {
    clearTimeout(timer);
    const name = cleanName(field.value);
    if (document.activeElement !== field) field.value = name;
    if (name === playerName) return;
    playerName = name;
    sound.save("name", name);
    room?.setName(name);
  };
  field.oninput = (e) => {
    clearTimeout(timer);
    if (!(e as InputEvent).isComposing) timer = window.setTimeout(commit, 500);
  };
  field.onblur = commit;
  field.onkeydown = (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.stopPropagation();
    if (e.isComposing) return;
    e.preventDefault();
    field.blur();
  };
}
function active() {
  return !!game && !game.w.over && !paused && view === "game";
}
function updateMusic() {
  sound.updateMusic(game?.w ?? null, own(), document.hidden || (view !== "home" && !active()));
}
const button = (act: string, label: string, img = "", color = "slate") =>
  '<button class="button ' +
  color +
  '" data-act="' +
  act +
  '">' +
  (img ? icon(img) : "") +
  label +
  "</button>";
const link = (act: string, label: string) =>
  '<button class="link" data-act="' + act + '">' + label + "</button>";
const close = (act: string) =>
  '<button class="square" aria-label="Close" data-act="' + act + '">' + icon("close") + "</button>";
function homeLink() {
  if (!room || game?.w.over) return link("home", "Back to menu");
  if (!room.host || (!room.local && roster.length > 1)) return link("home", "Leave game");
  return link("home", game ? "End game for everyone" : "Cancel game");
}

function show(layer: string) {
  document.getElementById("player-name")?.blur();
  if (layer === "field" || view === "field")
    document.title = layer === "field" ? "Field Guide · " + homeTitle : homeTitle;
  // A combat notice must not cover controls or the map after opening a menu.
  if (view === "game" && layer !== "game") el("toast").hidden = true;
  view = layer;
  if (preview && layer !== "game") showPreview();
  document.documentElement.classList.toggle("playing", layer === "game");
  const inGame = !!game;
  el("cover").hidden = inGame;
  el("home").hidden = layer !== "home";
  el("hud").hidden = !inGame || layer === "over";
  el("pause").hidden = layer !== "game";
  canvas.hidden = !inGame;
  el("overlay").hidden = layer === "game" || layer === "home";
  el("utility").hidden = !el("overlay").hidden;
  el("best").hidden = layer !== "home" || !best;
  el("best").innerHTML = icon("cup") + " Best wave " + best;
  if (el("overlay").hidden) el("panel").replaceChildren();
  if (layer === "game") {
    document.getSelection()?.removeAllRanges();
    canvas.focus({ preventScroll: true });
    guide();
  } else controls.clear();
  updateMusic();
}
function modal(layer: string, title: string, content: string) {
  show(layer);
  el("panel").innerHTML = '<h2 id="heading">' + title + "</h2>" + content;
  if (layer === "pause" || layer === "waiting") {
    el("panel").insertAdjacentHTML(
      "beforeend",
      '<div class="mix">' +
        nameField +
        '<button data-act="music"></button><button data-act="audio"></button></div>',
    );
    audioButtons();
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
function supply(player: Player, wood: number) {
  const slot = controls.slot;
  const item = equipment[slot];
  setText("grenade-count", player.grenades);
  let amount = "∞",
    low = false;
  if (isStructure(slot)) {
    amount = equipment[slot].cost + " planks";
    low = wood < equipment[slot].cost;
  } else if ("stock" in item) {
    const left = player[item.stock];
    amount = left + " / " + item.capacity;
    low = left <= Math.max(1, Math.floor(item.capacity / 6));
  }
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
    button.hidden = equipment[index].after > controls.cleared;
    button.disabled = !controls.available(index);
    button.setAttribute("aria-pressed", String(index === slot));
  });
  el("hud").classList.toggle("expanded", controls.cleared > 0);
  if (slot === rewardSlot) reward.hidden = true;
  setText("item", equipment[slot].name);
  setText("resource", isStructure(slot) ? "Cost" : "Ammo");
  el("amount").classList.toggle("infinite", slot === PISTOL);
  const player = game?.w.players.find((p) => p.id === own());
  if (game && player) supply(player, game.w.wood);
  const span = (key: string, name: string) => "<span><kbd>" + key + "</kbd> " + name + "</span>";
  el("guide").innerHTML = controls.build
    ? span("Click", "Build / repair") +
      span("Q/E", "Rotate") +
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
  el("turn").hidden = el("salvage").hidden = !controls.build;
  hintUntil = 0;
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
      "<p>You have " +
      OPENING_TICKS / HZ +
      " seconds to build before wave one. To revive a friend, stay close and avoid hits for " +
      REVIVE_TICKS / HZ +
      " seconds.</p><hr>" +
      line("Move", touch ? "Left stick" : keys("WASD") + " or arrows") +
      line("Aim and fire", touch ? "Drag the right stick" : keys("Left click")) +
      (touch ? line("Stop firing", "Release the stick") : line("Auto-fire at nearest", keys("Space"))) +
      line("Switch item", touch ? "Tap a slot" : keys("1–9", "0") + " or wheel") +
      line("Grenade", touch ? "Select, then tap ground" : keys("G") + " or " + keys("5") + " then click") +
      line("Build mode", touch ? "Hammer" : keys("B")) +
      line("Place or repair", touch ? "Tap nearby" : keys("Click") + " in build mode") +
      line("Rotate wall", touch ? "Turn arrow" : keys("Q") + " left / " + keys("E") + " right") +
      line("Salvage", touch ? "Minus, then tap wall" : keys("X") + " over wall") +
      "<hr><p>The pistol never runs out. Pulse can hit two zombies in a line and gets " +
      equipment[PULSE].refill +
      " shots back per wave. Friendly fire is off.</p>" +
      "<p>Tougher zombies drop gold crates more often. Run over one within " +
      CRATE_TICKS / HZ +
      " seconds for health, ammo and " +
      RAPID_TICKS / HZ +
      " seconds of rapid fire. Only the first player there gets it.</p><p>Every " +
      KILLS_PER_PLANK +
      " team kills earn a plank. Save up to " +
      PLANKS_PER_PLAYER * 2 +
      " solo, plus " +
      PLANKS_PER_PLAYER +
      " per friend. Repairs cost one plank.</p>" +
      "<hr><p>Clear waves to unlock gear for the whole team. A new run resets your gear.</p>" +
      equipment
        .map((item, i) =>
          item.after
            ? line("Clear wave " + item.after, (touch ? "" : keys(hotkey(i)) + " ") + item.name)
            : "",
        )
        .join("") +
      "<p>Blast walls explode when attacked. Space them close together to set off a chain.</p>" +
      button("back", "Got it", "", "gold"),
  );
}
function pauseMenu() {
  if (room?.host && !room.canOrder) return toast("Reconnecting…");
  if (!game || game.w.over) return;
  if (host()) {
    if (!paused) {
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
        (preview && room?.placement.latest ? button("placement", "Area map", "target") : "") +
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
  if (room?.host && !room.canOrder) return toast("Reconnecting…");
  if (!game) return;
  if (host()) {
    paused = false;
    nextStep = performance.now();
    room?.broadcast({ type: "pause", value: false });
  }
  if (!paused) show("game");
  else pauseMenu();
}
function end() {
  if (!game || view === "over") return;
  const w = game.w;
  best = Math.max(best, w.wave);
  sound.save("best", String(best));
  const seconds = Math.floor(w.tick / HZ);
  sound.defeat();
  modal(
    "over",
    "Overrun",
    '<div class="stat">Wave ' +
      w.wave +
      "</div><hr>" +
      '<div class="rule">Team kills <b>' +
      w.kills +
      "</b></div>" +
      '<div class="rule">Survived <b>' +
      Math.floor(seconds / 60) +
      "m " +
      (seconds % 60) +
      "s</b></div>" +
      '<div class="rule">Best wave <b>' +
      best +
      "</b></div><hr>" +
      (host() ? button("restart", "Fight again", "restart", "gold") : "<p>Waiting for a rematch.</p>") +
      (preview && room?.placement.latest ? link("report", "Save area report") : "") +
      '<div class="row result">' +
      link("score", "Copy result") +
      homeLink() +
      "</div>",
  );
}
function home() {
  room?.close();
  room = null;
  roster = [1];
  game = null;
  paused = skip = waiting = false;
  guestInputs.clear();
  prediction.reset();
  controls.reset();
  el("toast").hidden = true;
  if (hosted && location.pathname.startsWith("/join/")) history.replaceState(null, "", "/");
  else if (location.hash)
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      location.hash = "";
    }
  show("home");
}
function announceWave(wave: number) {
  notice("Wave " + wave);
  if (wave === 1 && controls.touch) return hint("Drag the right stick to fire", 3000);
  const next = equipment.find((item) => item.after === wave);
  const newType = variants.find((v) => v.wave === wave);
  if (wave > 1 && newType) hint(newType.name + " spotted!", 2600);
  else if (next) hint(next.name + " unlocks after this wave", 2400);
}
function enter() {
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
  show("game");
  hud(game!.w, lastStep);
  const { wave, intermission } = game!.w;
  if (!intermission) {
    announceWave(wave);
    sound.effect({ type: "wave", x: 0, y: 0 }, own());
  } else if (wave && intermission >= HZ * 3) showReward(wave);
}
function start() {
  if (room?.host && !room.canOrder) return toast("Reconnecting…");
  if (!host()) return;
  game = new Game([...roster], crypto.getRandomValues(new Uint32Array(1))[0]);
  paused = false;
  enter();
  state(undefined, true);
}
function coop() {
  modal(
    "coop",
    "Play co-op",
    close("home") +
      nameField +
      button("host", "Create game", "team", "gold") +
      '<div class="sub">or join a friend</div><div class="row"><input aria-label="Game code" id="join-code" maxlength="6" placeholder="Game code" autocomplete="off" spellcheck="false"><button class="small" data-act="join">Join</button></div>' +
      "<p>You can join before or during a wave.</p>",
  );
}
function invite() {
  if (!room) return "";
  if (hosted && !room.local) return new URL("/join/" + room.code, location.href).href;
  const url = new URL(location.href);
  url.searchParams.delete("placement");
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
const healthLabels = new Map<number, HTMLElement>();
function updateTeam() {
  const team = el("teammates");
  if (document.getElementById("players")) {
    const count = room && !room.host && !game ? room.lobbyCount : roster.length;
    setText("players", count + (count === 1 ? " player ready" : " players ready"));
  }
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
    const ms = room.peers.get(id === room.leaderId ? 1 : id)?.ms;
    const row = document.createElement("div");
    row.className = "mate";
    row.dataset.path = path;
    row.style.color = badge.color;
    row.innerHTML =
      '<svg viewBox="-1 -1 9 9" aria-hidden="true"><path fill="currentColor" d="' +
      badge.shape +
      '"/></svg><span></span><span class="connection"></span>';
    const name = document.createElement("bdi");
    name.textContent = labelFor(id);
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
function lobby() {
  if (!room) return;
  const isHost = host();
  const url = isHost && room.ready ? invite() : "";
  const loopback = /^(localhost|127\..*|0\.0\.0\.0|\[::1\])$/.test(location.hostname);
  const qr = url && !room.local && !loopback && location.protocol !== "file:" ? inviteQR(url) : "";
  const code = '<div class="sub">Game code</div><div id="code">' + room.code + "</div>";
  const info = room.local
    ? "This link works in another tab of this browser."
    : loopback
      ? "This address works on this computer. Use a shared site address to invite another device."
      : "Send the link or share the code with a friend.";
  const label = game ? "Invite friends" : "Co-op lobby";
  const actions = isHost
    ? game
      ? button("resume", "Resume", "play", "gold") + link("pause", "Back to pause")
      : button("start", "Start game", "play", "gold") + homeLink()
    : "<p>Waiting for the game to start.</p>" + homeLink();
  modal(
    "lobby",
    label,
    (qr
      ? '<div class="invite-card"><div>' + code + '<div class="scan">Scan to join</div></div>' + qr + "</div>"
      : code) +
      (url
        ? (qr ? "" : "<p>" + info + "</p>") +
          '<input id="invite" readonly aria-label="Invite link">' +
          button("copy", '<span id="copy-label" aria-live="polite">Copy invite link</span>', "copy")
        : isHost
          ? "<p>Invites are unavailable. You can still play.</p>"
          : "") +
      '<div class="lobby-team">' +
      nameField +
      '<div id="players" role="status"></div></div>' +
      actions,
  );
  updateTeam();
  const field = el("invite") as HTMLInputElement | null;
  if (field) {
    field.value = url;
    field.onclick = () => field.select();
  }
}
function failed(reason: string) {
  const wasHost = host(),
    survivor = own();
  if (reason === "replaced" && room) retryCode = room.code;
  room?.close();
  room = null;
  roster = [1];
  updateTeam();
  guestInputs.clear();
  prediction.reset();
  if (wasHost && game && (reason !== "replaced" || game.w.players.length === 1)) {
    for (const p of game.w.players.slice()) if (p.id !== survivor) game.leave(p.id);
    if (game.w.players[0]) game.w.players[0].id = 1;
    pauseMenu();
    toast("Couldn’t invite friends. Try again.");
    return;
  }
  game = null;
  paused = false;
  const version = reason === "version",
    missing = reason === "missing",
    full = reason === "full",
    replaced = reason === "replaced",
    closed = reason === "closed";
  modal(
    "fail",
    version
      ? "Game updated"
      : missing
        ? "Game not found"
        : full
          ? "Game full"
          : replaced
            ? "Connection lost"
            : closed
              ? "Game ended"
              : "Couldn’t connect",
    "<p>" +
      (version
        ? "Refresh the page with your friends, then start a new game."
        : missing
          ? "Check the game code or ask your friend for a new invite."
          : full
            ? "There’s no room for another player yet. Try again when someone leaves."
            : replaced
              ? "Your place expired. Try again to rejoin your friends."
              : closed
                ? "Ask your friend for a new invite to play again."
                : "Try again in a moment.") +
      "</p>" +
      button("retry", "Try again", "restart", "gold") +
      link("home", "Back to menu"),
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
  modal("transfer", "Reconnecting", "<p>Keeping your place in the game…</p>" + link("home", "Leave game"));
  if (!members) return;
  const live = new Set([own(), ...members]);
  const retained = roster.filter((id) => live.has(id));
  for (const id of retained) live.delete(id);
  roster = [...retained, ...live];
  if (game && !game.w.over) {
    for (const id of live) game.addPlayer(id);
    const keep = new Set(roster);
    for (const p of game.w.players.slice()) if (!keep.has(p.id)) game.leave(p.id);
  }
  room.names.restore(room.names.snapshot(), roster);
  room.names.set(own(), playerName);
}
function continueRoom(compact: boolean) {
  if (!room?.host) return;
  waiting = false;
  if (!game) {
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
function openRoom(asHost: boolean, code: string) {
  if (room && room.host && asHost) {
    lobby();
    return;
  }
  room?.close();
  retryCode = asHost ? "" : code;
  modal(
    "connect",
    asHost ? "Creating game" : "Joining game",
    "<p>Connecting…</p>" + link(game ? "cancel" : "home", "Cancel"),
  );
  room = new Room(asHost, code, {
    ready: () => {
      if (room?.host) room.names.set(own(), playerName);
      if (room?.host && (view === "connect" || view === "lobby")) lobby();
      if (room?.host && !room.ready) toast("New invitations are unavailable");
    },
    join: (id) => {
      if (!room?.host) {
        if (playerName) room?.setName(playerName);
        return;
      }
      if (game && !game.w.over && !game.addPlayer(id)) {
        room.reject(id);
        return;
      }
      roster.push(id);
      // Existing peers perform the same deterministic admission locally.
      // Only the new player needs the full world and cosmetic metadata.
      if (game) room?.broadcast({ type: "member", id, joined: true, path: room.pathFor(id) }, id);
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
      if (!room?.host) {
        failed("closed");
        return;
      }
      roster = roster.filter((n) => n !== id);
      guestInputs.delete(id);
      if (game && !game.w.over) game.leave(id);
      if (game) room?.broadcast({ type: "member", id, joined: false });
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
    world: () => game?.w,
    transfer,
    resume: continueRoom,
    packet: receive,
    connection: updateTeam,
    fail: failed,
  });
  room.observeAreas = asHost && preview;
}
function state(id?: number, start = false, reuse = false) {
  if (!room?.host) return;
  if (!game) return room.lobby(roster.length, id);
  if (!id) updateTeam();
  const msg: Packet = {
    type: "state",
    areaVersion: room.observeAreas ? 1 : undefined,
    // Every browser can build the exact opening camp from the same seed.
    // Mid-wave joins and repairs still receive a complete authoritative world.
    startSeed: start ? game.w.seed : undefined,
    world: start || reuse ? null : game.w,
    checkpoint: reuse ? { tick: game.w.tick, hash: checkpointHash(game.w) } : undefined,
    roster,
    paused,
    paths: [...room.paths],
    names: room.names.snapshot(),
  };
  if (id) room.send(id, msg);
  else room.broadcast(msg);
}
function receive(id: number, msg: Packet) {
  if (!room) return;
  if (room.host) {
    if (!room.paths.has(id)) return;
    if (msg.type === "sync") state(id);
    if (msg.type === "input" && active()) {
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
    room.lobbyCount = msg.count;
    if (view === "lobby") updateTeam();
    else lobby();
    return;
  }
  if (msg.type === "state") {
    if (msg.checkpoint) {
      const verified = room.recover(game?.w, msg.roster, msg.checkpoint);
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
    if (game.w.tick + 1 !== msg.seq) {
      sync();
      return;
    }
    advance(msg.inputs, msg.skip, msg.ack);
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
  room?.send(1, { type: "sync" });
}
function readCommand() {
  const me = game?.w.players.find((p) => p.id === own());
  if (!me || !active()) return idle();
  return cleanInput(controls.read(me, true));
}
function sampleGuest() {
  if (!room || !game || waiting || paused || game.w.over) return;
  const me = game.w.players.find((p) => p.id === own());
  if (!me) return;
  const input = active() ? cleanInput(controls.read(prediction.player ?? me, true)) : idle();
  const command = prediction.sample(game, me, input, (e) => {
    arena.impact(e, me.id);
    sound.effect(e, me.id);
  });
  room.submit(areaOf(me), command);
}
function advance(inputs: Frame, early: boolean, ack?: number) {
  if (!game) return;
  const was = game.w.intermission;
  if (room?.observeAreas) room.placement.routes.frame(room, game.w, inputs);
  arena.motion.capture(game.w.tick, game.w.players);
  const started = room ? performance.now() : 0;
  game.step(inputs, early);
  if (room) {
    const done = performance.now();
    recentStepMs += (done - started - recentStepMs) * 0.1;
    if (room.observeAreas) room.placement.step(room, game, done, done - started, ack);
  }
  if (game.w.tick % 6 === 0 || !!was !== !!game.w.intermission) updateMusic();
  lastStep = performance.now();
  const myId = own();
  arena.beginEffects(game.w.players.length);
  let remoteSounds = 0;
  for (const e of game.events) {
    if (e.who === myId && prediction.played(e, ack)) continue;
    if (e.who !== myId && e.type !== "wave" && !arena.visible(e)) continue;
    arena.impact(e, myId);
    if (e.who === myId || e.type === "wave" || (!e.pellet && remoteSounds++ < 3)) sound.effect(e, myId);
    if (e.type === "wave") announceWave(game.w.wave);
    if (e.type === "pickup" && e.who === myId) {
      sawCrate = true;
      hintUntil = 0;
    }
    if (e.type === "error" && e.who === own()) hint(e.msg!);
    if (e.type === "down")
      toast(e.who === own() ? "Down! A friend can revive you." : "Stay close and avoid hits to revive");
  }
  if (!sawCrate && game.w.crates.length) {
    sawCrate = true;
    hint("Run over gold crates for health, ammo and rapid fire", 4000);
  }
  if (!was && game.w.intermission) {
    notice("Wave clear", 1300);
    showReward(game.w.wave);
    const full = game.w.wood >= plankLimit(game.w);
    hint((full ? "Planks full" : "+" + CLEAR_PLANKS + " planks") + "   /   Health and ammo bonus", 2000);
  }
  if (game.w.over) end();
}
function stepHost() {
  if (!game || !active() || !host() || (room && !room.canOrder)) return;
  const inputs: Frame = { [own()]: readCommand() };
  for (const [id, stream] of guestInputs) {
    const command = stream.take(game.w.tick);
    if (command) inputs[id] = command;
    else guestInputs.delete(id);
  }
  if (room) markFacingOnly(game.w, inputs);
  const early = skip;
  skip = false;
  advance(inputs, early);
  room?.broadcast({
    type: "step",
    seq: game.w.tick,
    inputs,
    skip: early,
    hash: game.w.tick % 60 === 0 ? checksum(game.w) : undefined,
  });
  if (game.w.over) room?.flush();
}
const tickLength = 1000 / HZ;
function clock() {
  if (!game || paused || game.w.over) return;
  const now = performance.now();
  if (!host()) {
    // Sampling never waits for a round trip or replays a burst after tab sleep.
    if (now >= nextStep) {
      sampleGuest();
      nextStep = Math.max(now, nextStep + tickLength);
    }
    return;
  }
  if (!active()) return;
  if (now - nextStep > tickLength * 5) nextStep = now;
  while (nextStep <= now) {
    stepHost();
    nextStep += tickLength;
  }
}
function setText(id: string, text: string | number) {
  if (el(id).textContent !== String(text)) el(id).textContent = String(text);
}
function hud(w: World, now: number) {
  if (preview && view === "game") showPreview(room?.placement.latest);
  const player = w.players.find((p) => p.id === own()) ?? w.players[0];
  const previous = controls.slot,
    previousGun = controls.gun;
  if (controls.sync(player, cleared(w))) {
    guide();
    if (previous === GRENADE && !player.grenades) hint("Out of grenades", 1400);
    else if (previousGun !== controls.gun)
      hint(equipment[previousGun].name + " empty  /  Switched to pistol", 1900);
  }
  if (!w.intermission || w.intermission < HZ * 3) reward.hidden = true;
  supply(player, w.wood);
  setText("hp", player.health);
  setText("kills", w.kills);
  setText("wood", w.wood);
  const pct = player.health + "%";
  const hp = el("health").firstElementChild as HTMLElement;
  if (hp.style.width !== pct) hp.style.width = pct;
  const opening = w.wave === 0;
  el("hud").classList.toggle("opening", opening);
  setText("number", opening ? "Build time" : "Wave " + String(w.wave).padStart(2, "0"));
  if (opening) el("wave").style.setProperty("--remaining", String(w.intermission / OPENING_TICKS));
  setText(
    "left",
    w.intermission
      ? (opening ? "Wave 1 in " : "Build  ") + Math.ceil(w.intermission / HZ) + "s"
      : w.zombies.length + w.spawning + " left",
  );
  if (healthLabels.size)
    for (const p of w.players) {
      const label = healthLabels.get(p.id);
      if (!label) continue;
      const hp = p.health ? " " + p.health + " HP" : " Down";
      if (label.textContent !== hp) label.textContent = hp;
    }
  el("skip").hidden = !w.intermission || !host() || !active();
  setText("skip", opening ? "Start wave 1" : "Start next wave");
  if (room && active() && now - lastStep > 1500) {
    noticeUntil = 0;
    setText("notice", "Reconnecting…");
  } else if (now > noticeUntil) setText("notice", player.health ? "" : "Down");
  const gun = equipment[controls.gun];
  const item = equipment[controls.slot];
  if (now > hintUntil)
    setText(
      "hint",
      !player.health
        ? player.revive
          ? "Reviving…"
          : "Waiting for a teammate"
        : player.rapid
          ? "Rapid fire  ·  " + Math.ceil(player.rapid / HZ) + "s"
          : controls.build
            ? controls.salvage
              ? "Tap a wall to salvage"
              : ("stock" in gun
                  ? gun.name + " " + player[gun.stock] + " / " + gun.capacity + "   ·   "
                  : "") + ("tip" in item ? item.tip : "Repair for 1 plank")
            : opening
              ? controls.touch
                ? "Tap the hammer to build"
                : "Right-click or press B to build"
              : "",
    );
}
function paint(now: number) {
  if (game && !el("arena").hidden && game.w.players.length) {
    const player = game.w.players.find((p) => p.id === own()) ?? game.w.players[0];
    const predicted = active() ? prediction.visual(now) : undefined;
    const command = controls.read(predicted ?? player, false);
    arena.draw(
      game,
      own(),
      command,
      controls.build,
      controls.salvage,
      now,
      Math.max(0, (now - lastStep) / tickLength),
      controls.touch,
      !active(),
      pathFor,
      labelFor,
      predicted,
      !host(),
    );
    hud(game.w, now);
  }
  requestAnimationFrame(paint);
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
async function action(act: string) {
  if (act !== "audio" && act !== "music") {
    sound.unlock();
    sound.select();
  }
  switch (act) {
    case "solo":
    case "restart":
    case "start":
      start();
      break;
    case "help":
      how();
      break;
    case "field":
      history.pushState({ fromMenu: true }, "", "#guide");
      followLocation();
      break;
    case "field-close":
      if (history.state?.fromMenu) history.back();
      else {
        home();
        el("home").querySelector<HTMLElement>('[data-act="field"]')?.focus();
      }
      break;
    case "home":
      home();
      break;
    case "back":
      if (returnTo === "pause") pauseMenu();
      else show("home");
      break;
    case "pause":
      pauseMenu();
      break;
    case "placement":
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
      if (preview && room?.host && room.placement.latest) saveReport(room.placement);
      break;
    case "resume":
      resume();
      break;
    case "coop":
      coop();
      break;
    case "host":
      openRoom(true, roomCode());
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
    case "copy": {
      const field = el("invite") as HTMLInputElement;
      const label = el("copy-label");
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
      label.textContent = copied ? "Link copied!" : "Copy selected link";
      clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => (label.textContent = "Copy invite link"), 2400);
      break;
    }
    case "score": {
      if (!game?.w.over) return;
      const { wave, kills, tick, peak } = game.w;
      const text =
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
      try {
        await navigator.clipboard.writeText(text);
        toast("Result copied");
      } catch {
        const out = document.createElement("input");
        out.id = "invite";
        out.readOnly = true;
        out.value = text;
        el("panel").querySelector("[data-act=score]")?.replaceWith(out);
        out.select();
      }
      break;
    }
    case "cancel":
      room?.close();
      room = null;
      pauseMenu();
      break;
    case "retry":
      if (retryCode) openRoom(false, retryCode);
      else openRoom(true, roomCode());
      break;
    case "skip":
      if (game?.w.intermission && host()) skip = true;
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
    case "turn":
      controls.rotateWall(1);
      guide();
      break;
    case "salvage":
      controls.salvage = !controls.salvage;
      guide();
      break;
  }
}
document.addEventListener("keydown", (e) => {
  if (e.code === "Tab" && !el("overlay").hidden) {
    const fields = el("panel").querySelectorAll<HTMLElement>('button:not([tabindex="-1"]),input');
    if (e.shiftKey && document.activeElement === fields[0]) {
      e.preventDefault();
      fields[fields.length - 1]?.focus();
    } else if (!e.shiftKey && document.activeElement === fields[fields.length - 1]) {
      e.preventDefault();
      fields[0]?.focus();
    }
  }
  if (e.repeat) return;
  if (e.shiftKey && e.code === "F8" && view === "game" && room?.host && room.observeAreas) {
    e.preventDefault();
    preview = !preview;
    if (!preview) showPreview();
    return;
  }
  if (e.key === "Escape") {
    if (view === "game" && controls.build) {
      controls.toggle();
      guide();
    } else if (view === "game") pauseMenu();
    else if (view === "pause") resume();
    else if (view === "placement") pauseMenu();
    else if (view === "help") void action("back");
    else if (view === "field") void action("field-close");
    else if (view === "lobby" && game) pauseMenu();
    else if (view === "connect" && game) void action("cancel");
    else if (["coop", "lobby", "connect", "fail"].includes(view)) home();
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
window.addEventListener("resize", () => arena.resize());
window.addEventListener("pagehide", () => {
  sound.updateMusic(null, own(), true);
  room?.close();
});
window.addEventListener("pageshow", updateMusic);

decorate();
marque();
embers();
audioButtons();
el("screen").hidden = !document.fullscreenEnabled;
show("home");
function followLocation() {
  if (game || room) return;
  if ((view === "home" || view === "field") && /^#guide(\/|$)/.test(location.hash)) {
    modal("field", "Field guide", close("field-close") + '<div id="field"></div>');
    fieldGuide(el("field"));
    return;
  }
  if (view === "field") {
    show("home");
    el("home").querySelector<HTMLElement>('[data-act="field"]')?.focus();
  }
  if (view !== "home" && view !== "coop") return;
  const invitation = new URLSearchParams(location.hash.slice(1)).get("room")?.toUpperCase();
  if (!invitation || !/^[A-Z2-9]{6}$/.test(invitation)) return;
  // Keep the address bar shareable after the invite page opens the game.
  if (hosted) history.replaceState(null, "", "/join/" + invitation);
  openRoom(false, invitation);
}
window.addEventListener("hashchange", followLocation);
followLocation();
setInterval(clock, 10);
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
      step: stepHost,
    },
  });
}
