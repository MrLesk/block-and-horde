import {
  BARRICADE,
  BAZOOKA,
  GRENADE,
  PISTOL,
  cooldownStep,
  equipment,
  hasSupply,
  bestGun,
  idle,
  isSlot,
  isStructure,
  type Command,
  type Gun,
  type Player,
  type Slot,
  type Structure,
} from "./game.ts";
import { Arena } from "./render.ts";
import { unlock } from "./audio.ts";

type Point = { x: number; y: number };

// Safari can zoom even with a fixed viewport. Cancel browser gestures, leaving
// pointer events available for simultaneous movement, aiming and button taps.
function preventTouchZoom() {
  const options = { capture: true, passive: false };
  const cancel = (event: Event) => {
    if (event.cancelable) event.preventDefault();
  };
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, cancel, options);
  }
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length > 1) cancel(event);
    },
    options,
  );
  document.addEventListener("dblclick", (event) => {
    if (!(event.target instanceof HTMLInputElement)) cancel(event);
  });
}

// Each stick owns one finger, even when it slides past the edge of the pad.
// Ignore other touches until that finger lifts or the game cancels the gesture.
function bindStick(
  id: string,
  active: () => boolean,
  update: (x: number, y: number, dragged: boolean) => void,
  release?: () => void,
) {
  const pad = document.getElementById(id)!;
  const knob = pad.firstElementChild as HTMLElement;
  let pointer: number | null = null;
  let startX = 0,
    startY = 0,
    dragged = false;
  let cx = 0,
    cy = 0,
    radius = 0;
  const move = (e: PointerEvent) => {
    if (pointer !== e.pointerId) return;
    const dx = e.clientX - cx,
      dy = e.clientY - cy;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) >= 9) dragged = true;
    const scale = radius / Math.max(radius, Math.hypot(dx, dy));
    knob.style.transform = "translate(" + dx * scale + "px," + dy * scale + "px)";
    // Clamp only the knob. A longer pull can reach a more distant target.
    update(dx / radius, dy / radius, dragged);
  };
  const reset = () => {
    const previous = pointer;
    pointer = null;
    if (previous !== null && pad.hasPointerCapture(previous)) pad.releasePointerCapture(previous);
    knob.style.transform = "";
    update(0, 0, false);
  };
  pad.onpointerdown = (e) => {
    if (!active() || pointer !== null || e.button !== 0) return;
    e.preventDefault();
    unlock();
    const r = pad.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    radius = Math.max(1, (r.width - knob.offsetWidth) / 2);
    startX = e.clientX;
    startY = e.clientY;
    dragged = false;
    pointer = e.pointerId;
    pad.setPointerCapture(pointer);
    move(e);
  };
  pad.onpointermove = move;
  const end = (e: PointerEvent) => {
    if (pointer !== e.pointerId) return;
    if (release && e.type === "pointerup" && active()) {
      move(e);
      release();
    }
    reset();
  };
  pad.onpointerup = end;
  pad.onpointercancel = end;
  pad.onlostpointercapture = end;
  return reset;
}

export class Controls {
  keys = new Set<string>();
  arena: Arena;
  touch = matchMedia("(pointer:coarse)").matches;
  mouse: Point | null = null;
  manual = false;
  private stickAim: Point | null = null;
  private releasedAim: Point | null = null;
  private groundPointer: number | null = null;
  private resetMove: () => void;
  private resetAim: () => void;
  slot: Slot = PISTOL;
  gun: Gun = PISTOL;
  wall: Structure = BARRICADE;
  cleared = 0;
  private empty = 0;
  get build() {
    return isStructure(this.slot);
  }
  get aiming() {
    return this.stickAim ? "stick" : this.groundPointer !== null ? "ground" : null;
  }
  vertical = false;
  salvage = false;
  // Keep taps that start and finish between two simulation steps.
  tap: 0 | 1 | 2 = 0;
  pad = [0, 0];
  target: {
    point: Point | null;
    action: 1 | 2 | 3;
    slot: Slot;
    vertical: boolean;
  } | null = null;
  constructor(arena: Arena, active: () => boolean, change: (attempt?: Slot) => void, inGame = active) {
    this.arena = arena;
    if (this.touch || navigator.maxTouchPoints > 0) preventTouchZoom();
    const canvas = arena.canvas;
    for (const type of ["contextmenu", "selectstart", "dragstart", "copy"]) {
      document.addEventListener(
        type,
        (e) => {
          if (inGame()) e.preventDefault();
        },
        true,
      );
    }
    const finger = (e: PointerEvent) => this.touch && e.pointerType === "touch";
    const move = (e: PointerEvent) => {
      if (finger(e) && e.pointerId !== this.groundPointer) return;
      this.mouse = { x: e.clientX, y: e.clientY };
    };
    canvas.addEventListener("pointermove", move);
    // A trackpad can send a stream of small deltas from a single swipe.
    let lastWheel = -Infinity,
      wheelDelta = 0;
    window.addEventListener(
      "wheel",
      (e) => {
        if (!active() || e.ctrlKey || e.metaKey || !e.deltaY) return;
        e.preventDefault();
        const gap = e.timeStamp - lastWheel;
        lastWheel = e.timeStamp;
        if (e.deltaMode === 0 && Math.abs(e.deltaY) < 80) {
          if (gap > 90) wheelDelta = 0;
          if (Math.abs(wheelDelta) >= 24) return;
          wheelDelta += e.deltaY;
          if (Math.abs(wheelDelta) < 24) return;
        }
        this.cycle(Math.sign(e.deltaY));
        change();
      },
      { passive: false },
    );
    canvas.addEventListener("pointerdown", (e) => {
      unlock();
      if (!active()) return;
      if (finger(e)) {
        if ((!this.build && this.slot !== GRENADE) || this.stickAim) return;
        // A two-finger pinch on the map should never spend supplies.
        if (this.groundPointer !== null) return this.cancelGround();
        this.resetAim();
        this.groundPointer = e.pointerId;
        canvas.setPointerCapture(e.pointerId);
        move(e);
        return;
      }
      move(e);
      canvas.setPointerCapture(e.pointerId);
      if (this.build || e.button === 2) {
        this.request(this.salvage ? 2 : 1);
      } else if (e.button === 0 && this.slot === GRENADE) {
        this.request(3);
      } else if (e.button === 0) {
        this.manual = true;
        this.tap = 1;
      }
    });
    const up = (e: PointerEvent) => {
      if (this.groundPointer === e.pointerId) {
        // A quick tap and a drag both commit the last preview, once. Sliding
        // onto a control or losing capture abandons the placement.
        if (
          e.type === "pointerup" &&
          active() &&
          document.elementFromPoint(e.clientX, e.clientY) === canvas
        ) {
          move(e);
          this.request(this.slot === GRENADE ? 3 : this.salvage ? 2 : 1);
        }
        this.cancelGround();
        return;
      }
      if (e.button === 0 || e.type === "pointercancel") this.manual = false;
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    window.addEventListener("keydown", (e) => {
      if (!active() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Space" && this.touch) return;
      if ((e.code === "KeyQ" || e.code === "KeyE") && !this.build) return;
      if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      unlock();
      if (/^(Digit|Numpad)[0-9]$/.test(e.code)) {
        const slot = (Number(e.code.slice(-1)) + 9) % 10;
        if (isSlot(slot)) {
          this.select(slot);
          change(slot);
        }
        return;
      }
      switch (e.code) {
        case "Space":
          this.tap = 2;
          return;
        case "KeyB":
          this.toggle();
          break;
        case "KeyQ":
        case "KeyE":
          this.rotateWall(e.code === "KeyQ" ? -1 : 1);
          return;
        case "BracketLeft":
        case "BracketRight":
          this.cycle(e.code === "BracketLeft" ? -1 : 1);
          break;
        case "KeyR":
          if (!this.build) this.select(this.wall);
          this.rotateWall(1);
          break;
        case "KeyX":
          this.request(2);
          break;
        case "KeyG":
          this.request(3);
          break;
        default:
          return;
      }
      change();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.clear());
    this.resetMove = bindStick("stick", active, (x, y) => {
      const length = Math.max(1, Math.hypot(x, y));
      this.pad[0] = Math.abs(x / length) > 0.36 ? Math.sign(x) : 0;
      this.pad[1] = Math.abs(y / length) > 0.36 ? Math.sign(y) : 0;
    });
    let bounds: { up: number; down: number } | null = null;
    this.resetAim = bindStick(
      "attack",
      () => active() && this.groundPointer === null,
      (x, y, dragged) => {
        const length = Math.hypot(x, y);
        const grenade = this.slot === GRENADE;
        const deliberate = grenade || this.gun === BAZOOKA;
        const deadZone = deliberate ? 0.45 : 0.3;
        // Landing a thumb off-centre isn't a deliberate release gesture.
        if (length <= deadZone || (!dragged && deliberate)) {
          bounds = null;
          this.stickAim = null;
          return;
        }
        if (this.build) {
          this.slot = this.gun;
          this.salvage = false;
          change();
        }
        let reach = 384;
        if (grenade) {
          // Measure once per pull. Keep the landing marker between the wave
          // counter and the equipment bar, even on a short landscape screen.
          const { width, height } = canvas;
          if (!bounds) {
            const scale = height / window.innerHeight;
            const top = document.getElementById("wave")!.getBoundingClientRect().bottom;
            const bottom = document.getElementById("equipment")!.getBoundingClientRect().top;
            bounds = { up: height / 2 - top * scale, down: bottom * scale - height / 2 };
          }
          const vertical = Math.max(12, (y < 0 ? bounds.up : bounds.down) - 16);
          const edge = Math.min((width / 2 - 12) / Math.abs(x), vertical / Math.abs(y)) * length;
          reach = Math.max(1, edge * Math.min(1, (length - deadZone) / (2 - deadZone)));
        }
        this.stickAim = { x: Math.round((reach * x) / length), y: Math.round((reach * y) / length) };
      },
      () => {
        if (this.stickAim && (this.slot === GRENADE || this.slot === BAZOOKA))
          this.releasedAim = this.stickAim;
      },
    );
  }
  private cancelGround() {
    if (this.groundPointer === null) return;
    const pointer = this.groundPointer;
    this.groundPointer = null;
    this.mouse = null;
    const canvas = this.arena.canvas;
    if (canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
  }
  toggleSalvage() {
    this.cancelGround();
    this.salvage = !this.salvage;
  }
  clear() {
    this.keys.clear();
    this.manual = false;
    this.resetMove();
    this.resetAim();
    this.cancelGround();
    this.releasedAim = null;
    this.tap = 0;
    this.target = null;
  }
  reset() {
    this.clear();
    this.slot = this.gun = PISTOL;
    this.wall = BARRICADE;
    this.cleared = this.empty = 0;
    this.vertical = this.salvage = false;
    this.mouse = null;
  }
  available(slot: Slot) {
    return equipment[slot].after <= this.cleared && !(this.empty & (1 << slot));
  }
  sync(player: Player, cleared: number) {
    let empty = 0;
    for (let i = 0; i < equipment.length; i++) if (isSlot(i) && !hasSupply(player, i)) empty |= 1 << i;
    if (this.empty === empty && this.cleared === cleared) return false;
    this.empty = empty;
    this.cleared = cleared;
    if (!this.available(this.gun) || (this.slot === GRENADE && !player.grenades))
      this.gun = bestGun(player, cleared);
    if (!this.available(this.wall)) this.wall = BARRICADE;
    if (!this.available(this.slot)) this.select(this.gun);
    return true;
  }
  select(slot: Slot) {
    if (!this.available(slot)) return;
    if (isStructure(slot)) this.wall = slot;
    else if (slot !== GRENADE) this.gun = slot;
    this.slot = slot;
    this.salvage = false;
    if (this.touch) {
      this.cancelGround();
      this.releasedAim = null;
      this.mouse = null;
    }
    if (this.touch || this.build || slot === GRENADE) {
      this.manual = false;
      this.resetAim();
    }
    this.tap = 0;
  }
  cycle(direction: number) {
    for (let i = 1; i <= equipment.length; i++) {
      const slot = (this.slot + i * direction + equipment.length) % equipment.length;
      if (isSlot(slot) && this.available(slot)) return this.select(slot);
    }
  }
  toggle() {
    this.select(this.build ? this.gun : this.wall);
  }
  rotateWall(direction: -1 | 1) {
    // Both quarter-turns switch the footprint of a straight wall.
    this.vertical = !this.vertical;
    this.arena.turnPreview(direction);
  }
  request(action: 1 | 2 | 3) {
    if (this.mouse || action === 3)
      this.target = {
        point: this.mouse && this.arena.worldPoint(this.mouse.x, this.mouse.y),
        action,
        slot: this.slot,
        vertical: this.vertical,
      };
  }
  read(p: Player, consume: boolean): Command {
    const held = (a: string, b: string) => Number(this.keys.has(a) || this.keys.has(b));
    const dx = this.pad[0] || held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft");
    const dy = this.pad[1] || held("KeyS", "ArrowDown") - held("KeyW", "ArrowUp");
    const point =
      consume && this.target
        ? this.target.point
        : this.mouse && this.arena.worldPoint(this.mouse.x, this.mouse.y);
    const cmd = idle();
    cmd.slot = this.slot;
    cmd.dx = dx;
    cmd.dy = dy;
    const release = consume ? this.releasedAim : null;
    const aim = release ?? this.stickAim;
    if (aim && !(consume && this.target)) {
      cmd.ax = aim.x;
      cmd.ay = aim.y;
      if (this.slot === GRENADE) cmd.action = release ? 3 : 0;
      else if (this.slot !== BAZOOKA || release) cmd.fire = 1;
      if (release) this.releasedAim = null;
      return cmd;
    }
    cmd.ax = point ? point.x - p.x : this.touch ? 0 : 44;
    cmd.ay = point ? point.y - p.y : 0;
    cmd.vertical = this.vertical;
    cmd.fire = this.keys.has("Space") ? 2 : this.manual && !this.build ? 1 : this.tap;
    if (consume && p.cool <= cooldownStep(p)) this.tap = 0;
    if (this.target && consume) {
      cmd.action = this.target.action;
      cmd.slot = this.target.slot;
      cmd.vertical = this.target.vertical;
      this.target = null;
    }
    if (consume && cmd.fire === 1 && !cmd.action) cmd.ay += 7;
    return cmd;
  }
}
