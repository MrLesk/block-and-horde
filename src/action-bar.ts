import type { Controls } from "./controls.ts";
import type { BirdView } from "./bird-view.ts";
import { equipment, isLob, isStructure, GRENADE, PISTOL, SNIPER, SNARE, TURRET, type Slot, type Gun, type Player, type Structure } from "./game.ts";
import { icon } from "./art.ts";
import { unlock, select } from "./audio.ts";
import { GamepadInput } from "./gamepad.ts";
import { MapMarkers } from "./map-markers.ts";
import { ToolWheel } from "./tool-wheel.ts";
import {
  buildingGroups,
  buildingStat,
  categoryLabel,
  categoryOf,
  groupIcon,
  groupTitle,
  groups,
  lookupGuard,
  pickerIcon,
  nextIcon,
  rows,
  toolIcon,
  toolName,
  type BuildingCategory,
  type Group,
  type Marker,
  type Tool,
} from "./tools.ts";

const el = (id: string) => document.getElementById(id)!;
const key = (name: string) => (name ? "<kbd>" + name + "</kbd>" : "");
const hint = (name: string, action: string) => "<span>" + key(name) + action + "</span>";
const groupKeys = { Fight: "F", Build: "B", Map: "M" };
const buildKeys = "1–" + (rows.Build.length - 1);
const padKeys = { Fight: "", Build: "LT", Map: "Y" };

// One action model drives number keys, mouse wheel, buttons and both sticks.
// A map action is temporary. It never replaces the underlying slot or gun.
export class ActionBar {
  hud = el("hud");
  equipment = el("equipment");
  wheel: ToolWheel;
  pad: GamepadInput;
  marks: MapMarkers;
  buttons: HTMLButtonElement[] = [];
  marking?: Marker;
  private lastMarker: Marker = "Rally";
  private previous: Gun = PISTOL;
  private player?: Player;
  private mounted?: Group;
  private buildingTabs: HTMLButtonElement[] = [];
  private lastBuilding = new Map<BuildingCategory, Structure>();
  private picker: HTMLButtonElement;
  private tabs: HTMLButtonElement[] = [];
  private rail: HTMLElement;
  private assist: HTMLElement;
  private counts: HTMLElement[] = [];
  get touch() {
    return this.controls.touch && !this.pad.active;
  }
  get group(): Group {
    return this.marking ? "Map" : this.controls.build ? "Build" : "Fight";
  }
  get tools() {
    return rows[this.group];
  }
  get selected(): Tool {
    return this.marking ?? (this.controls.salvage ? "Salvage" : this.controls.slot);
  }
  get picking() {
    return this.wheel.open || !!this.marking;
  }
  constructor(
    readonly controls: Controls,
    readonly active: () => boolean,
    private change: (attempt?: Slot) => void,
    private notify: (text: string) => void,
    readonly bird: BirdView,
  ) {
    this.hud.classList.add("grouped");
    this.equipment.innerHTML =
      '<div id="action-head"><div id="action-groups" role="group" aria-label="Actions"></div>' +
      '<button id="picker" aria-expanded="false" aria-controls="tool-wheel" aria-describedby="amount"><span class="tool-image"></span><span class="build-category"></span><span id="item"></span>' +
      '<span id="quantity"><span id="resource"></span><span id="amount"></span></span>' +
      pickerIcon +
      lookupGuard +
      "</button></div>" +
      '<div id="build-tabs" role="group" aria-label="Building categories"></div>' +
      '<div id="action-row" role="group"></div>';
    el("touchbuild").hidden = el("salvage").hidden = el("guide").hidden = true;
    this.rail = el("action-row");
    this.assist = document.createElement("div");
    this.assist.id = "action-hints";
    el("dock").append(this.assist);
    this.picker = el("picker") as HTMLButtonElement;
    for (const group of groups) {
      const button = this.button(() => this.activate(group));
      button.dataset.group = group;
      button.setAttribute("aria-label", groupTitle(group));
      button.setAttribute("aria-keyshortcuts", groupKeys[group]);
      el("action-groups").append(button);
      this.tabs.push(button);
    }
    for (const { name, slots } of buildingGroups) {
      const tab = this.button(() => {
        const last = this.lastBuilding.get(name);
        const available = slots.filter((slot) => this.controls.available(slot));
        // Opening a category equips a usable building. A locked category
        // explains the unlock without switching away from the current tool.
        const stocked = available.filter((slot) => this.player?.[equipment[slot].stock]);
        const choices = stocked.length ? stocked : available;
        this.choose(last !== undefined && choices.includes(last) ? last : choices[0] ?? slots[0]);
      });
      tab.dataset.category = name;
      tab.setAttribute("aria-label", name);
      tab.setAttribute("aria-controls", "action-row");
      tab.innerHTML = categoryLabel(name) + '<span class="tab-lock">' + icon("lock") + "</span>" + lookupGuard;
      el("build-tabs").append(tab);
      this.buildingTabs.push(tab);
    }
    this.marks = new MapMarkers(controls.arena, this.hud);
    this.pad = new GamepadInput(this);
    this.wheel = new ToolWheel(this, this.picker);
    const shortcuts = document.createElement("div");
    shortcuts.id = "touch-tools";
    shortcuts.setAttribute("role", "group");
    const prev = this.button(() => this.cycle(-1));
    const next = this.button(() => this.cycle(1));
    prev.id = "tool-prev";
    next.id = "tool-next";
    prev.innerHTML = next.innerHTML = nextIcon;
    shortcuts.append(prev, next);
    el("dock").append(shortcuts);
    controls.bar = this;
  }

  private button(choose: () => void) {
    const button = document.createElement("button");
    button.type = "button";
    const press = () => {
      if (!this.active()) return;
      unlock();
      choose();
      this.controls.arena.canvas.focus({ preventScroll: true });
    };
    button.onclick = press;
    // Touch needs to work with a second finger already moving the player.
    button.addEventListener(
      "touchstart",
      (e) => {
        e.preventDefault();
        if (!button.disabled) press();
      },
      { passive: false },
    );
    return button;
  }
  reset() {
    this.marks.reset();
    this.previous = PISTOL;
    this.lastBuilding.clear();
    this.lastMarker = "Rally";
    this.player = undefined;
  }
  interrupt() {
    this.wheel.close();
    const refresh = !!this.marking || this.pad.buildHeld;
    this.marking = undefined;
    this.pad.clear();
    if (refresh) this.render();
  }
  remember(slot: Slot) {
    if (isStructure(slot)) this.lastBuilding.set(categoryOf(slot)!, slot);
    if (slot !== GRENADE && !isStructure(slot) && slot !== this.controls.gun)
      this.previous = this.controls.gun;
  }
  private done() {
    this.change();
    select();
  }
  private activate(group: Group) {
    if (group === "Map") this.toggleMap();
    else if (group === "Fight" && this.group === "Fight") this.swap();
    else if (group === "Fight" || this.group === "Build") this.fight();
    else this.build();
  }
  private leaveOverlay() {
    this.wheel.close();
    this.marking = undefined;
    this.controls.endAction();
    this.pad.suppressTrigger();
  }
  fight() {
    this.leaveOverlay();
    this.controls.select(this.controls.gun);
    this.done();
  }
  build() {
    this.leaveOverlay();
    this.controls.select(this.controls.wall);
    this.pad.startCursor(false);
    this.done();
  }
  toggleMap() {
    const closing = !!this.marking;
    this.leaveOverlay();
    if (!closing) {
      this.marking = this.lastMarker;
      this.pad.startCursor(true);
    }
    this.done();
  }
  private aimedPoint(player: Player) {
    const aim = this.controls.markerAim;
    if (aim) return { x: player.x + aim.x, y: player.y + aim.y };
  }
  releaseMarker() {
    const point = this.player && this.aimedPoint(this.player);
    if (point) this.placeMarker(point);
  }
  placeMarker(point: { x: number; y: number }) {
    if (!this.marking) return;
    if (!this.marks.add(this.marking, point)) return this.notify("Choose a spot inside the arena");
    this.marking = undefined;
    this.pad.suppressTrigger();
    this.done();
  }
  cancel() {
    if (this.wheel.open) this.wheel.close();
    else if (this.marking) this.toggleMap();
    else if (this.controls.build || this.controls.slot === GRENADE) this.fight();
    else return false;
    return true;
  }
  swap() {
    if (this.group !== "Fight") return;
    const c = this.controls;
    const target =
      c.slot === GRENADE
        ? c.gun
        : c.available(this.previous) && this.previous !== c.gun
          ? this.previous
          : rows.Fight.find(
              (id): id is Gun => typeof id === "number" && id !== GRENADE && id !== c.gun && c.available(id),
            );
    if (target !== undefined) this.choose(target);
  }
  choose(tool: Tool) {
    this.wheel.close();
    const c = this.controls;
    if (typeof tool === "number") {
      if (!c.available(tool)) return this.change(tool);
      if (this.marking || isStructure(tool) !== c.build) this.leaveOverlay();
      c.select(tool);
      if (isLob(tool)) this.pad.startCursor(true);
    } else {
      if (this.touch) c.endAction();
      if (tool === "Salvage") {
        if (!c.salvage) c.toggleSalvage();
      } else this.lastMarker = this.marking = tool;
    }
    this.done();
  }
  cycle(direction: number) {
    if (this.wheel.open) return;
    const items = this.tools,
      i = items.indexOf(this.selected);
    for (let n = 1; n < items.length; n++) {
      const tool = items[(i + n * direction + items.length) % items.length];
      if (typeof tool !== "number" || this.controls.available(tool)) return this.choose(tool);
    }
  }
  key(code: string) {
    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    if (this.wheel.open) return true;
    if (digit) {
      const tool = this.tools[Number(digit[1]) - 1];
      if (tool !== undefined) this.choose(tool);
    } else {
      switch (code) {
        case "KeyF":
          if (this.group !== "Fight") this.fight();
          break;
        case "KeyB":
          this.activate("Build");
          break;
        case "KeyM":
          this.toggleMap();
          break;
        case "KeyQ":
          this.wheel.pressQ();
          break;
        case "BracketLeft":
        case "BracketRight":
          this.cycle(code === "BracketLeft" ? -1 : 1);
          break;
        case "KeyR":
          this.choose(SNIPER);
          break;
        case "KeyT":
          this.choose(TURRET);
          break;
        case "KeyN":
          this.choose(SNARE);
          break;
        default:
          return !!this.marking && ["Space", "KeyG", "KeyX"].includes(code);
      }
    }
    unlock();
    return true;
  }

  detail(tool: Tool) {
    if (typeof tool !== "number") return tool === "Salvage" ? "Recover intact defenses" : "Mark once";
    const item = equipment[tool];
    if (item.after > this.controls.cleared) return "After wave " + item.after;
    if ("stock" in item && this.player) return this.player[item.stock] + " left";
    return "Unlimited";
  }
  private showItem(tool: Tool) {
    if (this.picker.dataset.tool === String(tool)) return;
    const category = categoryOf(tool);
    this.picker.dataset.category = category ?? "";
    this.picker.querySelector(".build-category")!.innerHTML = category ? categoryLabel(category) : "";
    this.picker.setAttribute(
      "aria-label",
      "Open " + groupTitle(this.group) + " wheel · " + (category ? category + " · " : "") + toolName(tool),
    );
    this.picker.querySelector(".tool-image")!.innerHTML = toolIcon(tool);
    this.picker.dataset.tool = String(tool);
  }

  // Preview the wall being repaired without changing the selected build tool.
  // Update counts in place so held buttons keep receiving pointer events.
  supply(player: Player, target: Tool = this.selected) {
    this.player = player;
    this.showItem(target);
    let changed = false;
    this.tools.forEach((tool, i) => {
      if (typeof tool !== "number") return;
      const item = equipment[tool];
      const count = this.counts[i];
      if (!count || !("stock" in item)) return;
      const left = player[item.stock];
      if (count.textContent === String(left)) return;
      count.textContent = String(left);
      count.classList.toggle("low", "hp" in item && left === 0);
      if ("hp" in item && item.after <= this.controls.cleared)
        this.buttons[i].setAttribute("aria-description", left + " left");
      changed = true;
    });
    if (changed && this.wheel.open) this.wheel.describe();
  }
  render() {
    const group = this.group,
      selected = this.selected,
      c = this.controls;
    const touch = this.touch,
      pad = this.pad.active,
      wheel = this.wheel.open;
    this.hud.dataset.group = group;
    this.hud.dataset.input = pad ? "pad" : touch ? "touch" : "keys";
    // On touch, share the hint cell so neither stick moves when Build opens.
    const tabs = el("build-tabs");
    if (touch && tabs.parentElement !== el("dock")) el("dock").append(tabs);
    if (!touch && tabs.parentElement !== this.equipment) this.rail.before(tabs);
    if (touch) {
      const item = group === "Fight" ? "weapon" : group === "Build" ? "build tool" : "marker";
      el("touch-tools").setAttribute("aria-label", groupTitle(group));
      el("tool-prev").setAttribute("aria-label", "Previous " + item);
      el("tool-next").setAttribute("aria-label", "Next " + item);
    }
    this.tabs.forEach((tab, i) => {
      const name = groups[i];
      const hot = pad ? padKeys[name] : groupKeys[name];
      tab.innerHTML = groupIcon[name] + groupTitle(name) + (touch ? "" : key(hot)) + lookupGuard;
      tab.setAttribute("aria-pressed", String(name === group));
      tab.title = name === "Fight" && group === "Fight" ? "Swap guns" : name === "Map" ? "Place a private marker" : name;
    });
    this.showItem(selected);
    const category = categoryOf(c.wall);
    if (group === "Build") {
      this.buildingTabs.forEach((tab, i) => {
        const { name, slots } = buildingGroups[i];
        const locked = slots.every((slot) => equipment[slot].after > c.cleared);
        tab.setAttribute("aria-pressed", String(name === category));
        tab.querySelector<HTMLElement>(".tab-lock")!.hidden = !locked;
        tab.title = locked ? this.detail(slots[0]) : name;
        tab.setAttribute("aria-description", locked ? tab.title : slots.map(toolName).join(", "));
      });
    }
    this.rail.setAttribute("aria-label", group === "Build" ? category + " and salvage" : groupTitle(group));
    if (this.mounted !== group) {
      this.mounted = group;
      this.buttons = this.tools.map((tool) => this.button(() => this.choose(tool)));
      this.counts = [];
    }
    this.tools.forEach((tool, i) => {
      const b = this.buttons[i];
      const name = toolName(tool);
      const item = typeof tool === "number" ? equipment[tool] : null;
      const locked = !!item && item.after > c.cleared;
      const lockedHint = locked ? ", unlocks after wave " + item!.after : "";
      b.className = "tool" + (locked ? " locked" : "");
      const building = typeof tool === "number" && isStructure(tool);
      b.dataset.category = categoryOf(tool) ?? "";
      b.hidden = building && !wheel && categoryOf(tool) !== category;
      b.dataset.tool = String(tool);
      b.disabled = !locked && typeof tool === "number" && !c.available(tool);
      b.title = name + lockedHint + (item && "tip" in item && !locked ? " · " + item.tip : "");
      b.setAttribute("aria-label", name + lockedHint);
      if (locked) b.removeAttribute("aria-description");
      b.setAttribute("aria-pressed", String(selected === tool));
      const alias = tool === GRENADE ? " G" : tool === SNIPER ? " R" : tool === TURRET ? " T" : tool === SNARE ? " N" : "";
      b.setAttribute("aria-keyshortcuts", String(i + 1) + alias);
      b.innerHTML =
        key(String(i + 1)) +
        '<span class="tool-image">' +
        toolIcon(tool) +
        "</span>" +
        (group === "Fight" ? "" : '<span class="tool-label">' + name + "</span>") +
        (building ? "<small>" + (locked ? this.detail(tool) : buildingStat(tool)) + "</small>" : "") +
        '<span class="tool-count">' +
        (tool === PISTOL ? "∞" : "") +
        "</span>" +
        (locked ? icon("lock") : "") +
        lookupGuard;
      this.counts[i] = b.querySelector(".tool-count")!;
      if (!wheel) b.removeAttribute("style");
    });
    if (this.player) this.supply(this.player);
    if (wheel) {
      this.wheel.mount();
      this.wheel.describe();
    } else this.rail.replaceChildren(...this.buttons);
    const verb = this.marking
      ? "Mark"
      : c.salvage
        ? "Salvage"
        : c.build
          ? "Place / repair"
          : c.slot === GRENADE
            ? "Throw"
            : "Fire";
    this.assist.innerHTML = this.wheel.usingPad
      ? hint("Release RB", "Equip") + hint("B", "Cancel")
      : wheel
        ? hint(this.wheel.usingKey ? "Release Q" : "Click", "Equip") + hint("Esc", "Cancel")
        : pad
          ? hint("LB / RB", "Cycle") +
            hint("Hold RB", "Wheel") +
            hint("RT", verb) +
            (this.marking ? hint("B", "Cancel") : c.build ? hint("Release LT", "Fight") : hint("X", "Swap"))
          : this.marking
            ? hint("Click", "Mark once") +
              hint("Esc", "Cancel") +
              hint("", "Return to " + (c.salvage ? "Salvage" : toolName(c.slot)))
            : c.build
              ? hint("Click", verb) +
                (c.salvage ? hint(buildKeys, "Place") : hint("Drag", "Row") + hint("X", "Salvage")) +
                hint("Space", "Cover fire")
              : hint("Click", verb) +
                hint("Q", "Swap / hold for wheel") +
                hint("Right click", "Build") +
                hint("Space", "Auto-fire");
  }
  poll(now: number) {
    this.pad.poll(now, this.player);
    if (this.player && this.active()) this.wheel.poll(now);
  }
  draw(now: number, player: Player) {
    let point;
    if ((this.pad.active || this.marking) && this.active() && !this.wheel.open) {
      if (this.pad.active) point = this.pad.target(player);
      else if (this.marking && this.controls.markerAim) point = this.aimedPoint(player);
      else if (this.marking && this.controls.mouse) {
        const { x, y } = this.controls.mouse;
        point = this.controls.arena.worldPoint(x, y);
      }
    }
    this.marks.draw(now, point);
  }
  instructions(line: (action: string, control: string) => string) {
    const pad = this.pad.active,
      touch = this.touch;
    return (
      line("Move", touch || pad ? "Left stick" : "WASD or arrows") +
      line(
        "Aim and fire",
        pad ? "Right stick + RT" : touch ? "Drag the right stick" : "Click · Space for auto-fire",
      ) +
      line(
        "Pick an item",
        pad
          ? "LB / RB to cycle"
          : touch
            ? "Tap the arrows above your item"
            : "1–" + rows.Fight.length + " or scroll in the active row",
      ) +
      line(
        "Quick wheel",
        pad
          ? "Hold RB, point right stick"
          : touch
            ? "Tap your current item at the bottom"
            : "Hold Q, point and release",
      ) +
      line("Swap last two guns", pad ? "X in Fight" : touch ? "Tap active Fight" : "Tap Q") +
      line("Choose a building", pad ? "Hold LT" : touch ? "Tap Build" : "B then " + buildKeys + " · N for snare · T for turret") +
      line(
        "Place or repair",
        pad
          ? "Aim at a tile, press RT"
          : touch
            ? "Tap ground or aim and release the hammer"
            : "Click or drag a row",
      ) +
      line("Salvage", pad || touch ? "Pick Salvage in Build" : "X over a building or Build " + rows.Build.length) +
      line("Return to Fight", pad ? "Release LT" : touch ? "Tap Fight" : "F (also B or Esc in Build)") +
      line(
        "Private marker",
        pad ? "Y, aim and press RT" : touch ? "Mark, pick a marker, tap ground" : "M then 1–3, click ground",
      ) +
      line(
        "Switch teammate",
        pad ? "D-pad left / right while down" : touch ? "Tap the arrows while down" : "← / → while down",
      ) +
      (pad
        ? line("Start wave / pause", "A / Menu")
        : touch
          ? "<p>In Build, hold and drag on the ground to place a row. Drag the right stick and release to place one item. Slide back to the center to cancel. The same gesture aims grenades, the bazooka and the grenade launcher in Fight.</p>"
          : line("Quick build / grenade", "Right-click / G")) +
      "<p>Only you can see your personal markers. After marking, you return to your previous tool. Use bird view for team orders.</p>"
    );
  }
}
