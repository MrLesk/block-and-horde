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

// Only an ordinary release on the captured control can commit a gesture.
// A lost capture, an interrupted touch or a release elsewhere just cancels it.
function bindHold(element: HTMLElement, finish: (up?: PointerEvent) => void) {
  let id: number | null = null;
  let touch = false;
  const end = (up?: PointerEvent) => {
    if (id === null) return;
    const previous = id;
    id = null;
    if (element.hasPointerCapture(previous)) element.releasePointerCapture(previous);
    finish(up);
  };
  const stop = (e: PointerEvent) => {
    if (e.pointerId === id)
      end(e.type === "pointerup" && e.button === 0 && e.target === element ? e : undefined);
  };
  window.addEventListener("pointerup", stop, true);
  window.addEventListener("pointercancel", stop, true);
  element.addEventListener("lostpointercapture", stop);
  // With two buttons down, releasing the first sends pointermove.
  element.addEventListener("pointermove", (e) => {
    if (id === e.pointerId && e.pointerType !== "touch" && !(e.buttons & 1)) end();
  });
  // Recover a missing pointer release without disturbing the other thumb.
  const touchEnded = (e: TouchEvent) => {
    if (touch && !e.targetTouches.length) end();
  };
  element.addEventListener("touchend", touchEnded, { passive: true });
  element.addEventListener("touchcancel", touchEnded, { passive: true });
  return {
    get id() {
      return id;
    },
    start(e: PointerEvent) {
      if (id !== null) {
        // A new press can reuse the ID of a gesture whose release was lost.
        if (id !== e.pointerId && element.hasPointerCapture(id)) return false;
        end();
      }
      // Capture can fail if the browser has already cancelled this pointer.
      try {
        element.setPointerCapture(e.pointerId);
      } catch (error) {
        if (error instanceof DOMException) return false;
        throw error;
      }
      id = e.pointerId;
      touch = e.pointerType === "touch";
      return true;
    },
    cancel: () => end(),
  };
}

// Each stick owns one finger, even when it slides past the edge of the pad.
function bindStick(
  id: string,
  active: () => boolean,
  update: (x: number, y: number, dragged: boolean) => void,
  release?: () => void,
) {
  const pad = document.getElementById(id)!;
  const knob = pad.firstElementChild as HTMLElement;
  let startX = 0,
    startY = 0,
    dragged = false;
  let cx = 0,
    cy = 0,
    radius = 0;
  const move = (e: PointerEvent) => {
    const dx = e.clientX - cx,
      dy = e.clientY - cy;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) >= 9) dragged = true;
    const scale = radius / Math.max(radius, Math.hypot(dx, dy));
    knob.style.transform = "translate(" + dx * scale + "px," + dy * scale + "px)";
    // Clamp only the knob. A longer pull can reach a more distant target.
    update(dx / radius, dy / radius, dragged);
  };
  const hold = bindHold(pad, (up) => {
    if (up && release && active()) {
      move(up);
      release();
    }
    knob.style.transform = "";
    update(0, 0, false);
  });
  pad.onpointerdown = (e) => {
    if (!active() || e.button !== 0 || !hold.start(e)) return;
    e.preventDefault();
    unlock();
    const r = pad.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    radius = Math.max(1, (r.width - knob.offsetWidth) / 2);
    startX = e.clientX;
    startY = e.clientY;
    dragged = false;
    move(e);
  };
  pad.onpointermove = (e) => {
    if (hold.id === e.pointerId) move(e);
  };
  return hold.cancel;
}

export class Controls {
  keys = new Set<string>();
  arena: Arena;
  touch = matchMedia("(pointer:coarse)").matches;
  mouse: Point | null = null;
  private press: ReturnType<typeof bindHold>;
  private ground = false;
  private stickAim: Point | null = null;
  private releasedAim: Point | null = null;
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
    return this.stickAim ? "stick" : this.ground ? "ground" : null;
  }
  get manual() {
    return !this.ground && this.press.id !== null;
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
      this.mouse = { x: e.clientX, y: e.clientY };
    };
    this.press = bindHold(canvas, (up) => {
      if (this.ground) {
        // Sliding onto a control abandons the preview, even under capture.
        if (up && active() && document.elementFromPoint(up.clientX, up.clientY) === canvas) {
          move(up);
          this.request(this.slot === GRENADE ? 3 : this.salvage ? 2 : 1);
        }
        this.ground = false;
        this.mouse = null;
      } else if (!up && this.tap === 1) this.tap = 0;
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!finger(e) || e.pointerId === this.press.id) move(e);
    });
    // A trackpad can send a stream of small deltas from a single swipe.
    let lastWheel = -Infinity,
      wheelDelta = 0;
    window.addEventListener(
      "wheel",
      (e) => {
        if (!active() || e.ctrlKey || e.metaKey || !e.deltaY) return;
        if (e.target instanceof Element && e.target.closest("#debug-panel")) return;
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
        if (this.ground) return this.press.cancel();
        if (!this.press.start(e)) return;
        this.resetAim();
        this.ground = true;
        move(e);
        return;
      }
      move(e);
      if (this.build || e.button === 2) {
        this.request(this.salvage ? 2 : 1);
      } else if (e.button === 0 && this.slot === GRENADE) {
        this.request(3);
      } else if (e.button === 0 && this.press.start(e)) {
        this.tap = 1;
      }
    });
    window.addEventListener("keydown", (e) => {
      if (!active() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("#debug-panel, #debug-toggle")) return;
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
    window.addEventListener("keyup", (e) => this.keys.delete(e.code), true);
    window.addEventListener("blur", () => this.clear());
    this.resetMove = bindStick("stick", active, (x, y) => {
      const length = Math.max(1, Math.hypot(x, y));
      this.pad[0] = Math.abs(x / length) > 0.36 ? Math.sign(x) : 0;
      this.pad[1] = Math.abs(y / length) > 0.36 ? Math.sign(y) : 0;
    });
    let bounds: { up: number; down: number } | null = null;
    this.resetAim = bindStick(
      "attack",
      () => active() && !this.ground,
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
  toggleSalvage() {
    if (this.ground) this.press.cancel();
    this.salvage = !this.salvage;
  }
  clear() {
    this.keys.clear();
    this.press.cancel();
    this.resetMove();
    this.resetAim();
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
      this.releasedAim = null;
      this.mouse = null;
    }
    if (this.touch || this.build || slot === GRENADE) {
      this.press.cancel();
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
