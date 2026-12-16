import { badgeIcon, badges } from "./connection.ts";
import { HZ, type World } from "./game.ts";
import type { Arena } from "./render.ts";
import type { Room } from "./room.ts";
import type { Directory } from "./regions/layout.ts";
import { areaColor, areaName, drawAreas, drawOverview } from "./debug-map.ts";
import { DebugPlayer } from "./debug-player.ts";

export const DEBUG_BUILD_TICKS = 5 * 60 * HZ;
const MAX_LOCAL = 4;
const PAGE_SIZE = 12;
const panel = `
  <header><span>Debug room</span>
    <button id="debug-copy" title="Copy invite link" aria-label="Copy invite link"></button>
    <button id="debug-close" aria-label="Hide debug panel" title="Hide panel (F8)">×</button>
  </header>
  <div class="debug-body">
    <div class="debug-line">
      <strong id="debug-host"></strong>
      <button id="debug-borders" aria-pressed="true">Borders on</button>
    </div>
    <canvas id="debug-map" width="504" height="360" aria-label="Arena areas, owners and players in view"></canvas>
    <div class="debug-line debug-key"><span>■ You</span><span>○ Host</span><span>□ Camera</span></div>
    <div id="debug-location"></div>
    <div class="debug-line debug-title">
      <strong id="debug-count"></strong>
      <button id="debug-add">+ Test player</button>
    </div>
    <div id="debug-players"></div>
    <div id="debug-pages" class="debug-line" hidden>
      <button id="debug-prev">Previous</button><span id="debug-page"></span><button id="debug-next">Next</button>
    </div>
    <div id="debug-status" role="status"></div>
    <div id="debug-loss" class="debug-line" hidden>
      <span>Simulate a lost connection</span>
      <button id="debug-cut" class="drop">Cut host link</button>
    </div>
    <div class="debug-line debug-title"><strong>Live stats</strong><span id="debug-speed"></span></div>
    <div class="debug-line"><span id="debug-generation"></span><span id="debug-tick"></span></div>
    <div id="debug-link"></div>
    <div id="debug-traffic"></div>
    <div id="debug-copies"></div>
    <div class="debug-line debug-title"><strong>Room events</strong><span id="debug-time"></span></div>
    <ol id="debug-log"></ol>
  </div>`;

const el = (id: string) => document.getElementById("debug-" + id)!;
function text(id: string, value: string) {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
}

export class DebugRoom {
  private readonly panel = document.createElement("aside");
  private readonly toggle = document.createElement("button");
  private readonly map: CanvasRenderingContext2D;
  private readonly players = new Set<DebugPlayer>();
  private readonly start = performance.now();
  private quick?: { run: () => void; deadline: number };
  private nextName = 1;
  private open = matchMedia("(min-width: 1200px) and (pointer: fine)").matches;
  private borders = true;
  private shown = false;
  private refresh = 0;
  private copyTimer = 0;
  private page = 0;
  private host = 0;
  private area = -1;
  private assignment = "";
  private members = new Set<number>();
  private rate?: { tick: number; now: number; sent: number; received: number; epoch: number };
  private change?: { start: number; term: number };
  private lostAt?: number;
  private message = "";
  private reconnecting = false;

  constructor(
    private readonly room: Room,
    private readonly arena: Arena,
    private readonly resize: () => void,
    private readonly invite: string,
    private readonly toast: (message: string) => void,
  ) {
    this.panel.id = "debug-panel";
    this.panel.setAttribute("aria-label", "Debug room");
    this.panel.innerHTML = panel;
    this.toggle.id = "debug-toggle";
    this.toggle.title = "Open debug panel (F8)";
    this.toggle.setAttribute("aria-controls", "debug-panel");
    this.toggle.textContent = "Debug";
    this.toggle.hidden = this.panel.hidden = true;
    document.body.append(this.panel, this.toggle);
    this.map = (el("map") as HTMLCanvasElement).getContext("2d")!;
    text("copy", room.code);
    el("copy").setAttribute("aria-label", "Copy invite link for room " + room.code);
    this.toggle.onclick = () => {
      this.toggle.blur();
      this.togglePanel();
    };
    this.panel.onclick = (event) => {
      const button = (event.target as Element).closest("button");
      if (!button) return;
      button.blur();
      switch (button.id) {
        case "debug-borders":
          this.borders = !this.borders;
          button.setAttribute("aria-pressed", String(this.borders));
          button.textContent = this.borders ? "Borders on" : "Borders off";
          break;
        case "debug-close":
          this.togglePanel();
          break;
        case "debug-copy":
          void this.copyLink();
          break;
        case "debug-add":
          this.add();
          break;
        case "debug-cut":
          this.drop(this.room.leaderId, "disconnect");
          break;
        case "debug-next":
          this.page++;
          el("players").scrollTop = 0;
          break;
        case "debug-prev":
          this.page--;
          el("players").scrollTop = 0;
          break;
        default:
          if (button.dataset.pass) this.pass(Number(button.dataset.pass));
          else if (button.dataset.drop) this.drop(Number(button.dataset.drop));
      }
      this.refresh = 0;
    };
    this.arena.areaOverlay = (c, layer) => {
      const d = room.regions.directory;
      if (this.borders && d && room.regions.running) drawAreas(c, arena, d, layer);
    };
  }

  private async copyLink() {
    try {
      await navigator.clipboard.writeText(this.invite);
      if (this.shown) {
        text("copy", "Copied!");
        clearTimeout(this.copyTimer);
        this.copyTimer = window.setTimeout(() => text("copy", this.room.code), 1800);
      }
    } catch {
      if (this.shown) this.toast("Share game code " + this.room.code);
    }
  }

  // This page can control only the seats created here. An invited
  // browser never gets permission to remove another human or seize the room.
  get owner() {
    if (this.room.host) return this.room;
    for (const { room } of this.players)
      if (room.host && room.id === this.room.leaderId && room.term === this.room.term) return room;
  }

  private player(id: number) {
    for (const p of this.players) if (p.room.debug && p.room.id === id) return p;
  }

  private log(message: string) {
    const item = document.createElement("li"),
      time = document.createElement("time");
    const sec = Math.floor((performance.now() - this.start) / 1000);
    time.textContent = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
    item.append(time, message);
    const list = el("log");
    list.prepend(item);
    if (list.childElementCount > 32) list.lastChild!.remove();
  }

  private pass(id: number) {
    const owner = this.owner;
    if (!owner?.passHost(id)) return this.toast("Wait for the room to finish connecting");
    this.message = "";
    this.log("Passing host from P" + owner.id + " to P" + id);
    this.change = { start: performance.now(), term: owner.term };
  }

  private drop(id: number, reason: "leave" | "disconnect" = "leave") {
    const player = this.player(id);
    if (!player || this.busy || !this.room.regions.stable) return;
    if (reason === "disconnect" && player.room !== this.owner) return;
    if (player.room.host) this.change = { start: performance.now(), term: player.room.term };
    this.log(
      (player.room.host ? "Host " : "Test player ") +
        "P" +
        id +
        (reason === "disconnect" ? " lost connection" : " left the game"),
    );
    this.players.delete(player);
    player.close(reason);
  }

  private get busy() {
    return (
      this.reconnecting ||
      this.room.passingTo !== undefined ||
      this.owner?.passingTo !== undefined ||
      !!this.change ||
      [...this.players].some((p) => !p.room.debug || !this.room.regions.directory?.seats.has(p.room.id))
    );
  }

  add() {
    if (!this.owner || this.players.size >= MAX_LOCAL || this.room.closed) return;
    const player = new DebugPlayer(this.room.code, "Scout " + this.nextName++, () => {
      if (!this.players.delete(player)) return;
      this.log(player.name + " lost connection");
      this.toast("Test player disconnected");
      this.refresh = 0;
    });
    this.players.add(player);
    this.refresh = 0;
  }

  quickStart(start: () => void) {
    this.quick = { run: start, deadline: performance.now() + 9000 };
    this.add();
    this.add();
  }

  private lobby(now: number) {
    const info = document.getElementById("debug-ready");
    if (!info) return;
    const ready = this.room.regions.readyPlayers.length;
    const count = this.room.paths.size;
    const button = document.querySelector<HTMLButtonElement>('[data-act="debug-add"]');
    if (button) button.disabled = this.players.size >= MAX_LOCAL;
    text(
      "ready",
      count < this.players.size
        ? "Connecting test players…"
        : count < 2
          ? "Invite two players or add test players to split the map."
          : ready + " of " + count + " guests ready to run areas",
    );
    if (this.quick && this.room.canOrder && ((count >= 2 && ready >= 2) || now >= this.quick.deadline)) {
      const { run } = this.quick;
      this.quick = undefined;
      run();
    }
  }

  show(visible: boolean) {
    if (visible === this.shown) return;
    this.shown = visible;
    this.layout();
  }
  transfer() {
    // For another player's transfer, measure the interruption we actually
    // see. For our own request include the wait for everyone's response.
    this.change ??= { start: this.lostAt ?? performance.now(), term: this.room.term - 1 };
    this.lostAt = undefined;
    this.refresh = 0;
  }
  togglePanel() {
    if (!this.shown) return;
    this.open = !this.open;
    this.layout();
  }
  private layout() {
    this.panel.hidden = !this.shown || !this.open;
    this.toggle.hidden = !this.shown || this.open;
    document.documentElement.classList.toggle("debug-room", this.shown);
    document.documentElement.classList.toggle("debug-open", !this.panel.hidden);
    this.refresh = 0;
    this.rate = undefined;
    this.resize();
  }

  private observe(now: number, d: Directory, area: number) {
    const r = this.room;
    if (r.leaderId !== this.host) {
      this.log(this.host ? "Host P" + this.host + " → P" + r.leaderId : "Room host P" + r.leaderId);
      this.host = r.leaderId;
    }
    const ids = d.seats;
    for (const id of this.members) if (!ids.has(id)) this.log("P" + id + " left");
    if (this.members.size)
      for (const id of ids.keys()) if (!this.members.has(id)) this.log("P" + id + " joined");
    if (this.area !== area && this.area >= 0 && area >= 0)
      this.log("Your area " + areaName(this.area) + " → " + areaName(area));
    this.area = area;
    const plan = r.term + "." + r.regions.epoch + "." + d.layout.workers.join(".");
    if (plan !== this.assignment) {
      const n = d.layout.regions.length;
      this.log(
        n +
          (n === 1 ? " area" : " areas") +
          " · " +
          d.layout.workers
            .slice(0, Math.min(4, n))
            .map((id, i) => areaName(i) + " P" + id)
            .join(" / ") +
          (n > 4 ? " …" : ""),
      );
      this.assignment = plan;
    }
    this.members = new Set(ids.keys());
    const error = this.owner?.passError ?? "";
    if (error && error !== this.message) {
      this.log(error);
      this.change = undefined;
      text("time", "");
    }
    this.message = error;
    if (this.change && r.term > this.change.term && r.regions.stable) {
      const duration = Math.round(now - this.change.start) + " ms";
      this.log("Match resumed in " + duration);
      text("time", duration);
      this.change = undefined;
    }
  }

  private status(d: Directory, owner: Room | undefined, busy: boolean) {
    const r = this.room,
      count = d.seats.size,
      policy = r.regions.policy;
    if (this.message) return this.message;
    if (this.change && !owner && r.term === this.change.term) return "Waiting for a new host…";
    if (this.lostAt !== undefined) return "Checking the connection to the host…";
    if (owner?.passingTo) return "Passing host to P" + owner.passingTo + "…";
    if (busy) return "Updating connections…";
    if (count >= policy.startAt && d.layout.regions.length < policy.target(count))
      return "More areas need players with a fast, stable connection.";
    if (!owner) return "P" + r.leaderId + " controls host changes.";
    if (owner !== r) return "Drop host to test recovery, or pass back to yourself.";
    if (this.players.size) return "Pass to a test player, then drop the host to test recovery.";
    return count < 2 ? "Invite a friend or add a test player." : "Pass keeps everyone in the match.";
  }

  private roster(d: Directory) {
    const root = el("players"),
      r = this.room,
      owner = this.owner;
    const busy = this.busy || !r.regions.stable;
    const canPass = owner?.canPass && !busy;
    const count = d.seats.size,
      pages = Math.ceil(count / PAGE_SIZE);
    this.page = Math.max(0, Math.min(this.page, pages - 1));
    el("pages").hidden = pages <= 1;
    if (pages > 1) {
      text("page", this.page + 1 + " / " + pages);
      (el("prev") as HTMLButtonElement).disabled = !this.page;
      (el("next") as HTMLButtonElement).disabled = this.page === pages - 1;
    }
    // Keep an open inspector bounded even at a large playtest.
    const ids = [...d.seats.keys()]
      .sort((a, b) => a - b)
      .slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE);
    for (const row of root.querySelectorAll<HTMLElement>("[data-player]"))
      if (!ids.includes(Number(row.dataset.player))) row.remove();
    for (const id of ids) {
      let row = root.querySelector<HTMLElement>('[data-player="' + id + '"]');
      if (!row) {
        row = document.createElement("div");
        row.dataset.player = String(id);
        row.innerHTML =
          '<div><div class="debug-name"><bdi></bdi></div><small></small></div><button class="pass">Pass</button><button class="drop">Drop</button>';
        const pass = row.querySelector<HTMLButtonElement>(".pass")!,
          drop = row.querySelector<HTMLButtonElement>(".drop")!;
        pass.dataset.pass = drop.dataset.drop = String(id);
        pass.setAttribute("aria-label", "Pass hosting to P" + id);
        drop.setAttribute("aria-label", "Disconnect test player P" + id);
        root.append(row);
      }
      const host = r.leaderId === id;
      const self = r.id === id;
      const player = this.player(id);
      const label = self ? "You" : player?.name || r.names.label(id);
      const name = "P" + id + (label ? " · " + label : "");
      const title = row.querySelector("bdi")!;
      if (title.textContent !== name) title.textContent = name;
      const i = d.layout.workers.indexOf(id);
      const primary = i >= 0 && i < d.layout.regions.length;
      const role = [
        host && "Host",
        primary ? "Runs " + areaName(i) : i >= 0 ? "Backup" : "",
        player && "Test",
      ].filter(Boolean);
      if (!self) {
        const path = r.pathFor(id);
        const badge = badges[path];
        if (row.dataset.path !== path) {
          row.dataset.path = path;
          row.querySelector(".route-icon")?.remove();
          title.insertAdjacentHTML("beforebegin", badgeIcon(badge));
        }
        role.push(badge.label);
        const ms = r.pingFor(id);
        if (ms !== undefined) role.push(Math.round(ms) + " ms");
      }
      const detail = role.join(" · ") || "Player";
      const small = row.querySelector("small")!;
      if (small.textContent !== detail) small.textContent = detail;
      row.style.setProperty("--role", primary ? areaColor(i) : host ? "#ffca53" : "#b9abc9");
      const pass = row.querySelector<HTMLButtonElement>(".pass")!;
      pass.hidden = host || !owner;
      pass.disabled = !canPass;
      const drop = row.querySelector<HTMLButtonElement>(".drop")!;
      drop.hidden = !player;
      drop.disabled = busy;
      const dropLabel = host ? "Drop host" : "Drop";
      if (drop.textContent !== dropLabel) drop.textContent = dropLabel;
    }
    text("count", count + (count === 1 ? " player" : " players"));
    const add = el("add") as HTMLButtonElement;
    add.hidden = !owner;
    add.disabled = busy || this.players.size >= MAX_LOCAL;
    el("loss").hidden = !owner || owner === r || busy;
    text("status", this.status(d, owner, busy));
  }

  private stats(now: number, tick: number) {
    const { regions, peers, socket } = this.room;
    const sent = regions.links?.stats.bytes ?? 0;
    const received = regions.links?.stats.incoming ?? 0;
    const epoch = regions.epoch;
    const last = this.rate;
    if (!last || epoch !== last.epoch || tick < last.tick || sent < last.sent || received < last.received) {
      this.rate = { now, tick, epoch, sent, received };
      text("speed", "");
      text("traffic", "Measuring area traffic…");
    } else if (now - last.now >= 1000) {
      const seconds = (now - last.now) / 1000;
      text("speed", Math.round((tick - last.tick) / seconds) + " ticks/s");
      const kb = (bytes: number) => Math.round(bytes / 1000 / seconds);
      text(
        "traffic",
        "Area data · " + kb(sent - last.sent) + " KB/s up · " + kb(received - last.received) + " KB/s down",
      );
      this.rate = { now, tick, epoch, sent, received };
    }
    const links = [...peers.values()].filter((p) => p.online).length;
    text("generation", "Term " + this.room.term + " · Map " + epoch);
    text("tick", "Tick " + tick);
    text(
      "link",
      "Signaling " +
        (socket?.readyState === WebSocket.OPEN ? "connected" : "asleep") +
        " · " +
        links +
        (links === 1 ? " room link" : " room links"),
    );
  }

  update(now: number, world: World | undefined) {
    if (now < this.refresh) return;
    this.refresh = now + 200;
    if (!world) return this.lobby(now);
    const r = this.room,
      regions = r.regions,
      d = regions.directory;
    if (!this.shown || !d) return;
    if (regions.running && !r.host && !this.change && !r.peers.get(1)?.online) this.lostAt ??= now;
    else this.lostAt = undefined;
    if (this.change) text("time", (Math.max(0, now - this.change.start) / 1000).toFixed(1) + " s…");
    if (!regions.running) {
      if (!this.reconnecting) {
        this.reconnecting = true;
        this.panel.classList.add("reconnecting");
        el("loss").hidden = true;
        for (const button of this.panel.querySelectorAll<HTMLButtonElement>(
          "[data-pass], [data-drop], #debug-add",
        ))
          button.disabled = true;
      }
      text("host", "Host P" + r.leaderId);
      text(
        "status",
        regions.phase === "connect"
          ? "Connecting area owners…"
          : regions.phase === "lock"
            ? "Waiting for all players…"
            : "Recovering the last saved state…",
      );
      this.refresh = 0;
      return;
    }
    if (this.reconnecting) {
      this.reconnecting = false;
      this.panel.classList.remove("reconnecting");
    }
    const me = world.players.find((p) => p.id === r.id);
    const area = me ? d.player(me) : -1;
    this.observe(now, d, area);
    if (this.panel.hidden) {
      this.toggle.textContent = "Debug" + (me ? " · " + areaName(area) : "");
      return;
    }
    drawOverview(this.map, this.arena, d, world, r.id, r.leaderId);
    text(
      "host",
      "Host P" +
        r.leaderId +
        " · " +
        d.layout.regions.length +
        (d.layout.regions.length === 1 ? " area" : " areas"),
    );
    const via = d.seats.get(r.id);
    text(
      "location",
      (me ? "In " + areaName(area) + " run by P" + d.layout.workers[area] : "Watching") +
        (via !== undefined ? " · Input via P" + d.layout.workers[via] : ""),
    );
    this.roster(d);
    this.stats(now, world.tick);
    const backups = me ? d.backups(area).map((i) => "P" + d.layout.workers[i]) : [];
    text("copies", me ? areaName(area) + " backups · " + (backups.join(", ") || "None") : "");
  }

  close() {
    clearTimeout(this.copyTimer);
    this.show(false);
    this.arena.areaOverlay = undefined;
    this.panel.remove();
    this.toggle.remove();
    for (const p of this.players) p.close();
    this.players.clear();
  }
}
