import { categoryLabel, categoryOf, groupTitle, lookupGuard, sector, toolName } from "./tools.ts";
import type { ActionBar } from "./action-bar.ts";

// The stick, tap and keyboard versions share the same buttons and angle math.
// A wheel gesture owns only its pointer. The other thumb can keep steering.
export class ToolWheel {
  private root = document.createElement("div");
  private hub = document.createElement("div");
  private source?: "key" | "button" | "pad";
  private index = -1;
  private x = 0;
  private y = 0;
  private radius = 0;
  private heldQ?: number;
  private drag?: { id: number; x: number; y: number; moved: boolean };
  get open() {
    return !!this.source;
  }
  get usingKey() {
    return this.source === "key";
  }
  get usingPad() {
    return this.source === "pad";
  }

  constructor(
    private bar: ActionBar,
    private button: HTMLButtonElement,
  ) {
    this.root.id = "tool-wheel";
    this.root.hidden = true;
    this.root.setAttribute("role", "group");
    this.hub.className = "hub";
    this.root.append(this.hub);
    bar.hud.append(this.root);
    button.onpointerdown = (e) => {
      if (!bar.active() || e.button !== 0 || this.drag) return;
      e.preventDefault();
      if (this.open) return this.close();
      try {
        button.setPointerCapture(e.pointerId);
      } catch {
        return;
      }
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      this.show("button");
    };
    button.onclick = (e) => {
      if (e.detail === 0 && bar.active()) this.open ? this.close() : this.show("button");
    };
    // Safari can retarget pointerup to a wheel sector that has appeared
    // under the finger. Finish at window capture and suppress its second tap.
    button.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
    window.addEventListener(
      "pointermove",
      (e) => {
        if (!this.open || this.usingPad) return;
        if (this.drag) {
          if (this.drag.id !== e.pointerId) return;
          const x = e.clientX - this.drag.x,
            y = e.clientY - this.drag.y;
          if (Math.hypot(x, y) > 14) this.drag.moved = true;
          if (!this.drag.moved) return;
          // A short thumb flick is relative to the item button. A longer pull
          // can land directly on any visible button.
          if (e.pointerType === "touch" && Math.hypot(x, y) < this.radius * 0.85) return this.point(x, y, 13);
        } else if (e.pointerType === "touch") return;
        this.point(e.clientX - this.x, e.clientY - this.y, this.radius * 0.36);
      },
      true,
    );
    window.addEventListener(
      "pointerup",
      (e) => {
        if (this.drag?.id !== e.pointerId) return;
        const moved = this.drag.moved;
        this.drag = undefined;
        if (moved) this.close(true);
      },
      true,
    );
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === this.drag?.id) this.close();
    };
    button.addEventListener("lostpointercapture", cancel);
    window.addEventListener("pointercancel", cancel, true);
    this.root.onclick = (e) => {
      if (e.target === this.root || this.hub.contains(e.target as Node)) this.close();
    };
  }
  pressQ() {
    if (!this.open) this.heldQ = performance.now();
  }
  releaseQ() {
    if (this.source === "key") this.close(true);
    else if (this.heldQ !== undefined && this.bar.active()) this.bar.swap();
    this.heldQ = undefined;
  }
  poll(now: number) {
    if (this.heldQ !== undefined && now - this.heldQ >= 180 && !this.open) this.show("key");
  }
  show(source: "key" | "button" | "pad") {
    if (this.open || !this.bar.active()) return;
    this.bar.controls.endAction();
    this.source = source;
    const touch = this.bar.touch,
      portrait = innerHeight >= innerWidth;
    const size = touch
      ? portrait
        ? Math.max(220, Math.min(295, innerWidth * 0.624))
        : Math.max(226, Math.min(284, innerHeight * 0.66))
      : Math.max(230, Math.min(334, innerWidth * 0.35, innerHeight * 0.43));
    const minSize = this.bar.group === "Fight" ? 236 : 0;
    const dim = Math.floor(Math.min(innerHeight - 24, innerWidth - 24, Math.max(minSize, size)));
    const r = (this.radius = dim / 2);
    const area = this.bar.equipment.getBoundingClientRect();
    const mouse = source === "key" && !touch ? this.bar.controls.mouse : null;
    const right =
      touch && !portrait
        ? Math.max(8, innerWidth - document.getElementById("attack")!.getBoundingClientRect().right - 8)
        : 8;
    this.x = Math.min(innerWidth - r - right, Math.max(r + 8, mouse?.x ?? innerWidth * (touch ? 1 : 0.78)));
    this.y = Math.min(
      innerHeight - r - 8,
      Math.max(
        r + 8,
        mouse?.y ??
          (touch
            ? (portrait ? area.top : innerHeight) - r - 7
            : Math.min(innerHeight * 0.5, area.top - r - 12)),
      ),
    );
    this.root.style.left = this.x + "px";
    this.root.style.top = this.y + "px";
    this.root.style.setProperty("--diameter", dim + "px");
    this.root.setAttribute("aria-label", groupTitle(this.bar.group) + " wheel");
    this.button.setAttribute("aria-expanded", "true");
    this.bar.hud.classList.add("picking");
    this.root.hidden = false;
    this.index = -1;
    this.bar.render();
    this.describe();
  }
  mount() {
    const buttons = this.bar.buttons;
    this.root.replaceChildren(this.hub, ...buttons);
    // Leave room between the nine square targets, including the diagonals.
    const radius = this.bar.group === "Fight" ? 38 : 35.5;
    buttons.forEach((b, i) => {
      const angle = (2 * Math.PI * i) / buttons.length;
      b.style.left = 50 + radius * Math.sin(angle) + "%";
      b.style.top = 50 - radius * Math.cos(angle) + "%";
    });
  }
  point(x: number, y: number, deadZone: number) {
    const next = sector(x, y, this.bar.tools.length, deadZone);
    if (next === this.index) return;
    this.index = next;
    this.describe();
  }
  describe() {
    this.bar.buttons.forEach((b, i) => b.classList.toggle("pointed", i === this.index));
    const tool = this.index < 0 ? this.bar.selected : this.bar.tools[this.index];
    const hint =
      this.index >= 0
        ? this.bar.detail(tool)
        : this.usingPad
          ? "Right stick"
          : this.bar.touch
            ? "Tap an item"
            : "Point to pick";
    const category = categoryOf(tool);
    this.hub.dataset.category = category ?? "";
    const label = category ? categoryLabel(category) : groupTitle(this.bar.group);
    this.hub.innerHTML = "<small>" + label + "</small>" + toolName(tool) + "<span>" + hint + "</span>" + lookupGuard;
  }
  close(commit = false) {
    this.heldQ = undefined;
    if (!this.open) return;
    const tool = this.bar.tools[this.index];
    this.drag = undefined;
    this.source = undefined;
    this.root.hidden = true;
    this.bar.hud.classList.remove("picking");
    this.button.setAttribute("aria-expanded", "false");
    this.bar.render();
    if (commit && tool !== undefined && this.bar.active()) this.bar.choose(tool);
  }
}
