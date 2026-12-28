import {
  BARRICADE,
  BAZOOKA,
  BUILD_RANGE,
  FLAMETHROWER,
  GRENADE,
  LAUNCHER,
  PISTOL,
  SNARE,
  SNIPER,
  TURRET,
  cooldownStep,
  equipment,
  hasSupply,
  lowerGun,
  toolbar,
  idle,
  isSlot,
  isLob,
  isStructure,
  type Command,
  type Game,
  type Gun,
  type Player,
  type Slot,
  type Structure,
} from "./game.ts";
import { BuildStroke } from "./build-stroke.ts";
import { Arena } from "./render.ts";
import { unlock } from "./audio.ts";
import type { ActionBar } from "./action-bar.ts";

type Point = { x: number; y: number };
// Classic controls keep the original number keys for defenses.
const letters = new Map<number, string>([[FLAMETHROWER, "F"], [SNIPER, "R"], [LAUNCHER, "L"], [TURRET, "T"], [SNARE, "N"]]);
const numberedSlots = toolbar.filter((slot) => !letters.has(slot));
export const hotkey = (slot: number) =>
  letters.get(slot) ?? String((numberedSlots.findIndex((id) => id === slot) + 1) % 10);
const gearKeys = new Map<string, Slot>();
for (const slot of toolbar) {
  const key = hotkey(slot);
  if (letters.has(slot)) gearKeys.set("Key" + key, slot);
  else {
    gearKeys.set("Digit" + key, slot);
    gearKeys.set("Numpad" + key, slot);
  }
}

// A browser or OS shortcut can swallow keyup. A fresh reversal must retire
// both aliases of the previous direction, even after the new key is lifted.
const up = ["KeyW", "ArrowUp"],
  down = ["KeyS", "ArrowDown"];
const left = ["KeyA", "ArrowLeft"],
  right = ["KeyD", "ArrowRight"];
const opposite = new Map([
  ...up.map((key) => [key, down] as const),
  ...down.map((key) => [key, up] as const),
  ...left.map((key) => [key, right] as const),
  ...right.map((key) => [key, left] as const),
]);

// Block browser gestures only during two-thumb play. Menus, including
// the pause screen, keep native pinch zoom.
function preventTouchZoom() {
  const options = { capture: true, passive: false };
  const cancel = (event: Event) => {
    if (event.cancelable && document.documentElement.classList.contains("playing")) event.preventDefault();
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
  let touch = false,
    button = 0;
  const end = (up?: PointerEvent) => {
    if (id === null) return;
    const previous = id;
    id = null;
    if (element.hasPointerCapture(previous)) element.releasePointerCapture(previous);
    finish(up);
  };
  const stop = (e: PointerEvent) => {
    if (e.pointerId === id)
      end(e.type === "pointerup" && e.button === button && e.target === element ? e : undefined);
  };
  window.addEventListener("pointerup", stop, true);
  window.addEventListener("pointercancel", stop, true);
  element.addEventListener("lostpointercapture", stop);
  // With two buttons down, releasing the first sends pointermove.
  element.addEventListener("pointermove", (e) => {
    if (id === e.pointerId && e.pointerType !== "touch" && !(e.buttons & (button === 2 ? 2 : 1))) end();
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
    check() {
      // Capture is released by the browser even if every end event is lost.
      if (id !== null && !element.hasPointerCapture(id)) end();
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
      button = e.button;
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
  return hold;
}

export class Controls {
  bar?: ActionBar;
  keys = new Set<string>();
  arena: Arena;
  touch = matchMedia("(pointer:coarse)").matches;
  mouse: Point | null = null;
  private press: ReturnType<typeof bindHold>;
  private ground = false;
  private rowAt = Infinity;
  private stroke = new BuildStroke();
  get drawing() {
    return this.stroke.active && !this.stroke.armed;
  }
  get rowReady() {
    return this.stroke.armed;
  }
  private stickAim: Point | null = null;
  private releasedAim: Point | null = null;
  private moveStick: ReturnType<typeof bindHold>;
  private aimStick: ReturnType<typeof bindHold>;
  // Browsers cannot poll W/A/S/D. Use a sustained stream of repeats only
  // when a single key owns it. Another key can stop OS repeat on a real hold.
  private repeating = "";
  private repeats = 0;
  private lastRepeat = 0;
  private repeatGap = 0;
  private expiry = Infinity;
  private lastRead = 0;
  private stopRepeats() {
    this.repeating = "";
    this.repeats = this.repeatGap = 0;
    this.expiry = Infinity;
  }
  private observeRepeat(code: string) {
    if (this.keys.size !== 1 || !this.keys.has(code)) return this.stopRepeats();
    const now = performance.now();
    const gap = now - this.lastRepeat;
    if (this.repeating !== code || gap > 250) {
      this.stopRepeats();
      this.repeating = code;
    } else {
      this.repeatGap = Math.max(this.repeatGap, gap);
      if (++this.repeats >= 2) this.expiry = now + Math.max(600, 6 * this.repeatGap);
    }
    this.lastRepeat = now;
  }
  private checkHolds() {
    this.moveStick.check();
    this.aimStick.check();
    this.press.check();
    if (this.keys.size === 0) return;
    if (!document.hasFocus()) {
      this.keys.clear();
      this.stopRepeats();
      return;
    }
    const now = performance.now();
    // A long frame can delay queued input. Require fresh repeat evidence.
    if (now - this.lastRead > 250) this.stopRepeats();
    else if (now >= this.expiry) {
      this.keys.delete(this.repeating);
      this.stopRepeats();
    }
    this.lastRead = now;
  }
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
  get markerAim() {
    return this.bar?.marking ? this.stickAim : null;
  }
  get manual() {
    return !this.ground && !this.stroke.active && this.press.id !== null;
  }
  salvage = false;
  // Keep taps that start and finish between two simulation steps.
  tap: 0 | 1 | 2 = 0;
  pad = [0, 0];
  target: {
    point: Point | null;
    action: Command["action"];
    slot: Slot;
  } | null = null;
  constructor(arena: Arena, active: () => boolean, change: (attempt?: Slot) => void, inGame = active) {
    this.arena = arena;
    if (this.touch || navigator.maxTouchPoints > 0) preventTouchZoom();
    const canvas = arena.canvas;
    // Cancel Safari's Look Up before a firm trackpad press becomes a force click.
    for (const type of ["contextmenu", "selectstart", "dragstart", "copy", "webkitmouseforcewillbegin"]) {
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
      if (this.ground || this.stroke.active) {
        const onMap = up && active() && document.elementFromPoint(up.clientX, up.clientY) === canvas;
        if (onMap) {
          move(up);
          if (this.stroke.active) this.stroke.extend(this.arena.worldPoint(up.clientX, up.clientY));
          if (this.bar?.marking) this.bar.placeMarker(this.arena.worldPoint(up.clientX, up.clientY));
          else if (this.ground && !this.drawing)
            this.request(this.slot === GRENADE ? 3 : this.slot === LAUNCHER ? 0 : this.salvage ? 2 : 1);
          this.stroke.end();
        } else this.stroke.cancel();
        if (this.ground) this.mouse = null;
        this.ground = false;
        this.rowAt = Infinity;
      } else if (!up && this.tap === 1) this.tap = 0;
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.bar?.wheel.open) return;
      if (this.press.id !== null ? e.pointerId !== this.press.id : finger(e)) return;
      move(e);
      if (this.stroke.active) this.trackRow();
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
        if (this.bar) return this.bar.cycle(Math.sign(e.deltaY));
        this.cycle(Math.sign(e.deltaY));
        change();
      },
      { passive: false },
    );
    canvas.addEventListener("pointerdown", (e) => {
      unlock();
      if (!active()) return;
      if (this.bar?.wheel.open) return this.bar.wheel.close();
      if (this.bar?.marking) {
        if (this.stickAim) return;
        if (e.button === 2) return this.bar.cancel();
        if (this.ground) return this.press.cancel();
        if (e.button !== 0 || !this.press.start(e)) return;
        this.ground = true;
        move(e);
        return;
      }
      if (finger(e)) {
        if ((!this.build && !isLob(this.slot)) || this.stickAim) return;
        // A two-finger pinch on the map should never spend supplies.
        if (this.ground) return this.press.cancel();
        if (!this.press.start(e)) return;
        this.aimStick.cancel();
        this.ground = true;
        if (this.build && !this.salvage) this.rowAt = performance.now() + 300;
        move(e);
        return;
      }
      move(e);
      if ((this.build && e.button === 0) || e.button === 2) {
        if (this.salvage) this.request(2);
        else if (this.press.start(e))
          this.stroke.begin(this.bar ? this.wall : this.slot, arena.worldPoint(e.clientX, e.clientY));
      } else if (e.button === 0 && this.slot === GRENADE) {
        this.request(3);
      } else if (e.button === 0 && this.press.start(e)) {
        this.tap = 1;
      }
    });
    window.addEventListener("keydown", (e) => {
      if (!active()) return;
      if (!e.repeat || e.code !== this.repeating) this.stopRepeats();
      if (e.metaKey || e.ctrlKey || e.altKey) {
        this.keys.clear();
        return;
      }
      if (e.target instanceof Element && e.target.closest("#debug-panel, #debug-toggle")) return;
      if (e.code === "Space" && this.touch) return;
      const reverse = opposite.get(e.code);
      if (reverse || e.code === "Space") e.preventDefault();
      if (e.repeat) return this.observeRepeat(e.code);
      if (!reverse && this.bar?.key(e.code)) {
        e.preventDefault();
        return;
      }
      if (reverse) for (const key of reverse) this.keys.delete(key);
      if (reverse || e.code === "Space") this.keys.add(e.code);
      unlock();
      const slot = gearKeys.get(e.code);
      if (slot !== undefined) {
        this.select(slot);
        change(slot);
        return;
      }
      switch (e.code) {
        case "Space":
          this.tap = 2;
          return;
        case "KeyB":
          this.toggle();
          break;
        case "BracketLeft":
        case "BracketRight":
          this.cycle(e.code === "BracketLeft" ? -1 : 1);
          break;
        case "KeyX":
          this.cancelRow();
          this.request(2);
          break;
        case "KeyG":
          this.cancelRow();
          this.request(3);
          break;
        default:
          return;
      }
      change();
    });
    window.addEventListener(
      "keyup",
      (e) => {
        if (e.code === "KeyQ") this.bar?.wheel.releaseQ();
        this.stopRepeats();
        if (
          e.key === "Meta" ||
          e.key === "Alt" ||
          e.key === "Control" ||
          !e.code ||
          e.code === "Unidentified"
        )
          this.keys.clear();
        else this.keys.delete(e.code);
      },
      true,
    );
    window.addEventListener("blur", () => this.clear());
    this.moveStick = bindStick("stick", active, (x, y) => {
      const length = Math.max(1, Math.hypot(x, y));
      this.pad[0] = Math.abs(x / length) > 0.36 ? Math.sign(x) : 0;
      this.pad[1] = Math.abs(y / length) > 0.36 ? Math.sign(y) : 0;
    });
    let bounds: { up: number; down: number } | null = null;
    this.aimStick = bindStick(
      "attack",
      () => active() && !this.ground && !this.bar?.wheel.open,
      (x, y, dragged) => {
        const length = Math.hypot(x, y);
        const grenade = isLob(this.slot);
        const placing = !!this.bar && this.build;
        const marking = !!this.bar?.marking;
        const deliberate = placing || marking || grenade || this.gun === BAZOOKA;
        const deadZone = deliberate ? 0.45 : 0.3;
        // Landing a thumb off-centre isn't a deliberate release gesture.
        if (length <= deadZone || (!dragged && deliberate)) {
          bounds = null;
          this.stickAim = null;
          return;
        }
        if (this.build && !this.bar) {
          this.cancelRow();
          this.slot = this.gun;
          this.salvage = false;
          change();
        }
        let reach = 384;
        if (placing && !marking) {
          // Leave half a tile for snapping near the edge of build range.
          reach = Math.min(BUILD_RANGE - 8, (length - deadZone) * 44);
        } else if (grenade || marking) {
          // Measure once per pull. Keep the landing marker between the wave
          // counter and the equipment bar, even on a short landscape screen.
          const { width, height } = canvas;
          if (!bounds) {
            const top = document.getElementById("wave")!.getBoundingClientRect().bottom;
            const bottom = document.getElementById("equipment")!.getBoundingClientRect().top;
            const cy = this.arena.y + height / 2;
            bounds = {
              up: cy - this.arena.worldPoint(0, top).y,
              down: this.arena.worldPoint(0, bottom).y - cy,
            };
          }
          const vertical = Math.max(12, (y < 0 ? bounds.up : bounds.down) - 16);
          const edge = Math.min((width / 2 - 12) / Math.abs(x), vertical / Math.abs(y)) * length;
          reach = Math.max(1, edge * Math.min(1, (length - deadZone) / (2 - deadZone)));
        }
        this.stickAim = { x: Math.round((reach * x) / length), y: Math.round((reach * y) / length) };
      },
      () => {
        if (this.bar?.marking) this.bar.releaseMarker();
        else if (this.stickAim && (this.build || isLob(this.slot) || this.slot === BAZOOKA))
          this.releasedAim = this.stickAim;
      },
    );
  }
  private trackRow() {
    if (!this.mouse) return;
    const { x, y } = this.mouse;
    if (document.elementFromPoint(x, y) !== this.arena.canvas) {
      this.stroke.extend(null);
      return;
    }
    const point = this.arena.worldPoint(x, y);
    if (this.stroke.active) this.stroke.extend(point);
    else this.stroke.begin(this.slot, point, true);
  }
  private cancelRow() {
    if (this.ground || this.stroke.active) this.press.cancel();
    this.stroke.cancel();
  }
  toggleSalvage() {
    this.cancelRow();
    this.salvage = !this.salvage;
  }
  finishWave() {
    this.bar?.interrupt();
    this.endAction();
  }
  endAction() {
    // Movement is continuous across waves. Keep both the physical
    // hold and its release tracking, including the movement stick's capture.
    // Cancel pending shots and placements so a late lift cannot spend stock.
    this.keys.delete("Space");
    if (this.repeating === "Space") this.stopRepeats();
    this.press.cancel();
    this.stroke.cancel();
    this.aimStick.cancel();
    this.releasedAim = null;
    this.tap = 0;
    this.target = null;
  }
  clear() {
    this.finishWave();
    this.keys.clear();
    this.stopRepeats();
    this.moveStick.cancel();
  }
  reset() {
    this.clear();
    this.bar?.reset();
    this.slot = this.gun = PISTOL;
    this.wall = BARRICADE;
    this.cleared = this.empty = 0;
    this.salvage = false;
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
    if (this.slot === GRENADE && !player.grenades) this.gun = lowerGun(player, GRENADE, cleared);
    else if (!this.available(this.gun)) this.gun = lowerGun(player, this.gun, cleared);
    if (!this.available(this.wall)) this.wall = BARRICADE;
    if (!this.available(this.slot)) this.select(this.gun);
    return true;
  }
  select(slot: Slot) {
    if (!this.available(slot)) return;
    this.bar?.remember(slot);
    this.cancelRow();
    if (isStructure(slot)) this.wall = slot;
    else if (slot !== GRENADE) this.gun = slot;
    this.slot = slot;
    this.salvage = false;
    if (this.touch) {
      this.releasedAim = null;
      if (this.target?.slot === LAUNCHER) this.target = null;
      this.mouse = null;
    }
    if (this.touch || this.build || slot === GRENADE) {
      this.press.cancel();
      this.aimStick.cancel();
    }
    this.tap = 0;
  }
  cycle(direction: number) {
    const start = toolbar.indexOf(this.slot);
    for (let i = 1; i <= toolbar.length; i++) {
      const slot = toolbar[(start + i * direction + toolbar.length) % toolbar.length];
      if (this.available(slot)) return this.select(slot);
    }
  }
  toggle() {
    this.select(this.build ? this.gun : this.wall);
  }
  request(action: Command["action"]) {
    if (this.mouse || action === 3)
      this.target = {
        point: this.mouse && this.arena.worldPoint(this.mouse.x, this.mouse.y),
        action,
        slot: this.slot,
      };
  }
  // Preview reads omit the game so they never consume a pending tap or tile.
  read(p: Player, game?: Game): Command {
    this.checkHolds();
    const consume = !!game;
    const held = (pair: string[]) => Number(this.keys.has(pair[0]) || this.keys.has(pair[1]));
    const dx = this.pad[0] || held(right) - held(left);
    const dy = this.pad[1] || held(down) - held(up);
    if (this.bar?.pad.active) return this.bar.pad.command(consume);
    if (this.bar?.picking) return { ...idle(), dx, dy, slot: this.slot };
    if (game && !this.target) {
      // The camera can move under a stationary mouse or finger.
      if (this.stroke.active || performance.now() >= this.rowAt) this.trackRow();
      const build = this.stroke.take(game, p);
      if (build) return { ...build, dx, dy, fire: this.keys.has("Space") ? 2 : 0 };
    }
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
      if (this.build) cmd.action = release ? (this.salvage ? 2 : 1) : 0;
      else if (this.slot === GRENADE) cmd.action = release ? 3 : 0;
      else if ((this.slot !== BAZOOKA && this.slot !== LAUNCHER) || release) cmd.fire = 1;
      // Keep one quick follow-up shot while the drum is still turning.
      if (release && (this.slot !== LAUNCHER || p.cool <= cooldownStep(p))) this.releasedAim = null;
      return cmd;
    }
    cmd.ax = point ? point.x - p.x : this.touch ? 0 : 44;
    cmd.ay = point ? point.y - p.y : 0;
    cmd.fire = this.keys.has("Space") ? 2 : this.manual && !this.build ? 1 : this.tap;
    if (consume && p.cool <= cooldownStep(p)) this.tap = 0;
    if (this.target && consume) {
      cmd.action = this.target.action;
      cmd.slot = this.target.slot;
      // A ground tap with the launcher is a gunshot aimed at that tile.
      if (!cmd.action) cmd.fire = 1;
      if (cmd.action || p.cool <= cooldownStep(p)) this.target = null;
    }
    if (consume && cmd.fire === 1 && !cmd.action && cmd.slot !== LAUNCHER) cmd.ay += 7;
    return cmd;
  }
}
