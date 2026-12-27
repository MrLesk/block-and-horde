import { COLS, ROWS, grid, idx } from "./grid.ts";
import type { Game, Player } from "./game.ts";
import type { Arena } from "./render.ts";
import { mapKey } from "./minimap.ts";
import { BirdMap, members, type Member } from "./bird-map.ts";
import { zone, type Order, type TeamOrders } from "./map-orders.ts";
import type { MapTiles } from "./regions/minimap.ts";

type Kind = Order["kind"];
const el = (id: string) => document.getElementById(id)!;
const set = (node: Element, value: string) => {
  if (node.textContent !== value) node.textContent = value;
};

export class BirdView {
  private root = el("bird-view");
  private opener = el("minimap-frame");
  private canvas = el("bird-map") as HTMLCanvasElement;
  private map: BirdMap;
  private selector = { Attack: el("bird-attack"), Defend: el("bird-defend") };
  private kind: Kind = "Attack";
  private cursor?: number;
  private origin = 0;
  private focus?: number;
  private next = 0;
  private nextRoster = 0;
  private health = 0;
  private hitUntil = 0;
  private lastOrder = { Attack: -Infinity, Defend: -Infinity };
  private messageUntil = 0;
  private padX = 0;
  private padY = 0;
  private pad = false;
  private rows = new Map<number, HTMLElement>();

  constructor(
    arena: Arena,
    private signals: TeamOrders,
    private actions: {
      player: () => Player | undefined;
      interrupt: () => void;
      issue: (kind: Kind, tile: number) => void;
      label: (id: number) => string;
    },
  ) {
    this.map = new BirdMap(this.canvas, arena);
    el("bird-key").innerHTML = mapKey;
    for (const [axis, labels] of [
      ["columns", "ABCDEFG"],
      ["rows", "12345"],
    ]) {
      const group = document.createElement("div");
      group.className = "bird-" + axis;
      group.setAttribute("aria-hidden", "true");
      for (const label of labels) {
        const cell = document.createElement("span");
        cell.textContent = label;
        group.append(cell);
      }
      el("bird-field").append(group);
    }
    this.opener.onclick = () => this.show();
    el("bird-close").onclick = () => this.close();
    this.selector.Attack.onclick = () => this.select("Attack");
    this.selector.Defend.onclick = () => this.select("Defend");
    this.canvas.onclick = (e) => {
      if (e.detail) this.cursor = this.map.tileAt(e.clientX, e.clientY);
      this.issue();
      if (e.pointerType === "touch") this.cursor = undefined;
    };
    this.canvas.onpointermove = (e) => {
      if (e.pointerType !== "touch") this.cursor = this.map.tileAt(e.clientX, e.clientY);
    };
    this.canvas.onpointerleave = () => {
      this.cursor = undefined;
    };
    this.root.oncontextmenu = (e) => e.preventDefault();
    window.addEventListener("keydown", (e) => this.key(e), true);
    new ResizeObserver(() => {
      if (this.open) this.map.resize();
    }).observe(this.canvas);
  }
  get open() {
    return !this.root.hidden;
  }
  show(pad = false) {
    const me = this.actions.player();
    if (this.open || !me?.health) return;
    this.origin = idx(grid(me.x), grid(me.y));
    this.cursor = pad ? this.origin : undefined;
    this.pad = pad;
    this.next = this.nextRoster = this.hitUntil = this.messageUntil = 0;
    this.health = me.health;
    this.focus = undefined;
    this.actions.interrupt();
    this.root.hidden = false;
    this.opener.setAttribute("aria-expanded", "true");
    this.root.dataset.input = pad ? "pad" : navigator.maxTouchPoints ? "touch" : "mouse";
    this.select("Attack");
    this.map.resize();
  }
  close() {
    if (!this.open) return;
    this.actions.interrupt();
    this.root.hidden = true;
    this.opener.setAttribute("aria-expanded", "false");
    this.rows.clear();
    el("bird-team").replaceChildren();
    this.padX = this.padY = 0;
    el("arena").focus({ preventScroll: true });
  }
  select(kind: Kind) {
    this.kind = kind;
    this.canvas.focus({ preventScroll: true });
    this.selector.Attack.setAttribute("aria-pressed", String(kind === "Attack"));
    this.selector.Defend.setAttribute("aria-pressed", String(kind === "Defend"));
    this.messageUntil = 0;
    this.next = 0;
  }
  notify(order: Order, name: string) {
    if (!this.open) return;
    set(el("bird-hint"), name + " · " + order.kind + " " + zone(order.tile));
    this.messageUntil = performance.now() + 2000;
    this.next = 0;
  }
  issue() {
    const now = performance.now();
    if (
      !this.open ||
      this.cursor === undefined ||
      !this.actions.player()?.health ||
      now - this.lastOrder[this.kind] < 350
    )
      return;
    this.lastOrder[this.kind] = now;
    this.actions.issue(this.kind, this.cursor);
  }
  move(dx: number, dy: number) {
    const t = this.cursor ?? this.origin;
    this.cursor = idx(
      Math.min(COLS - 1, Math.max(0, (t % COLS) + dx)),
      Math.min(ROWS - 1, Math.max(0, Math.floor(t / COLS) + dy)),
    );
    this.next = 0;
  }
  moveStick(dx: number, dy: number, dt: number) {
    this.padX += Math.abs(dx) > 0.2 ? dx * dt * 100 : 0;
    this.padY += Math.abs(dy) > 0.2 ? dy * dt * 100 : 0;
    const x = Math.trunc(this.padX),
      y = Math.trunc(this.padY);
    if (x || y) {
      this.move(x, y);
      this.padX -= x;
      this.padY -= y;
    }
  }
  private key(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) {
      if (this.open) e.stopPropagation();
      return;
    }
    if (!this.open) {
      if (
        e.code !== "KeyV" ||
        e.repeat ||
        (e.target instanceof Element && e.target.closest("input,textarea,#debug-panel"))
      )
        return;
      if (!this.actions.player()?.health) return;
      e.stopPropagation();
      e.preventDefault();
      return this.show();
    }
    // Consume gameplay shortcuts before they reach the arena or pause menu.
    e.stopPropagation();
    if (e.code === "Tab") {
      e.preventDefault();
      const fields = [this.canvas, el("bird-close"), this.selector.Attack, this.selector.Defend];
      const i = fields.indexOf(document.activeElement as HTMLElement);
      fields[(i + (e.shiftKey ? fields.length - 1 : 1)) % fields.length].focus({ preventScroll: true });
      return;
    }
    if ((e.code === "Enter" || e.code === "Space") && e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    const step = e.shiftKey ? 5 : 1;
    switch (e.code) {
      case "ArrowUp":
        return this.move(0, -step);
      case "ArrowDown":
        return this.move(0, step);
      case "ArrowLeft":
        return this.move(-step, 0);
      case "ArrowRight":
        return this.move(step, 0);
    }
    if (e.repeat) return;
    switch (e.code) {
      case "Escape":
      case "KeyV":
        return this.close();
      case "Digit1":
      case "Numpad1":
        return this.select("Attack");
      case "Digit2":
      case "Numpad2":
        return this.select("Defend");
      case "Enter":
      case "NumpadEnter":
        this.cursor ??= this.origin;
        return this.issue();
    }
  }

  private roster(team: Map<number, Member>, own: number) {
    const list = el("bird-team");
    set(el("bird-count"), "Team · " + team.size);
    for (const [id, row] of this.rows)
      if (!team.has(id)) {
        row.remove();
        this.rows.delete(id);
      }
    for (const [id, p] of team) {
      let row = this.rows.get(id);
      if (!row) {
        row = document.createElement("div");
        row.className = "bird-row" + (id === own ? " is-you" : "");
        row.dataset.id = String(id);
        row.innerHTML = "<small></small><bdi></bdi><span></span><i></i>";
        row.onpointerenter = () => {
          this.focus = id;
        };
        row.onpointerleave = () => {
          this.focus = undefined;
        };
        if (id === own) list.prepend(row);
        else list.append(row);
        this.rows.set(id, row);
      }
      row.classList.toggle("is-down", !p.health);
      set(row.children[0], zone(p.tile));
      set(row.children[1], p.name);
      set(row.children[2], id === own ? "Bird view" : p.activity);
      set(row.children[3], String(p.health));
    }
  }
  draw(now: number, game: Game, tiles: MapTiles | undefined, me: Player) {
    if (!this.open || now < this.next) return;
    this.next = now + 1000 / 20;
    const map = game.viewOnly ? tiles : undefined;
    const team = members(game, map, me, this.actions.label);
    if (me.health < this.health) this.hitUntil = now + 260;
    this.health = me.health;
    this.root.classList.toggle("hit", now < this.hitUntil);
    set(el("bird-hp"), String(me.health));
    if (now >= this.messageUntil)
      set(
        el("bird-hint"),
        this.pad
          ? "LB / RB · A to signal · B to exit"
          : this.root.dataset.input === "touch"
            ? "Tap the map to signal."
            : "Click the map to signal.",
      );
    if (now >= this.nextRoster || team.size !== this.rows.size) {
      this.roster(team, me.id);
      this.nextRoster = now + 200;
    }
    let highlight = this.focus;
    if (this.cursor !== undefined) {
      let best = 16;
      for (const p of team.values()) {
        const d =
          (p.x - ((this.cursor % COLS) + 0.5)) ** 2 + (p.y - (Math.floor(this.cursor / COLS) + 0.5)) ** 2;
        if (d < best) {
          best = d;
          highlight = p.id;
        }
      }
    }
    this.map.draw(game, map, team, me.id, this.signals.active, this.cursor, this.kind, highlight);
  }
}
