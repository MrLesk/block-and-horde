import { BUILD_RANGE, GRENADE, LAUNCHER, isLob, idle, type Command, type Player } from "./game.ts";
import type { ActionBar } from "./action-bar.ts";

// The standard browser mapping uses the same indices for Xbox and PlayStation.
const A = 0,
  B = 1,
  X = 2,
  Y = 3,
  LB = 4,
  RB = 5,
  LT = 6,
  RT = 7,
  VIEW = 8,
  MENU = 9;
const el = (id: string) => document.getElementById(id)!;
const click = (id: string) => {
  const b = el(id);
  if (b.getClientRects().length) b.click();
};

export class GamepadInput {
  active = false;
  buildHeld = false;
  private index = -1;
  private previous: boolean[] = [];
  private shoulderAt?: number;
  private lastPoll = 0;
  private suppress = true;
  private center = false;
  private fire = false;
  private tap = false;
  private action: Command["action"] = 0;
  private dx = 0;
  private dy = 0;
  private aim = { x: 1, y: 0 };
  private cursor = { x: 36, y: 0 };
  private available = typeof navigator.getGamepads === "function";

  constructor(private bar: ActionBar) {
    // Switching input devices must never leave a trigger or direction held.
    for (const event of ["pointerdown", "keydown", "wheel"])
      window.addEventListener(event, () => this.deactivate(), { capture: true, passive: true });
    window.addEventListener("gamepaddisconnected", (e) => {
      if (e.gamepad.index === this.index) {
        this.index = -1;
        this.previous = [];
        this.deactivate();
      }
    });
  }
  private activate() {
    this.bar.controls.clear();
    this.active = true;
    this.suppress = false;
    this.bar.render();
  }
  private deactivate() {
    if (!this.active) return;
    this.active = false;
    this.bar.controls.clear();
    this.bar.render();
  }
  clear() {
    this.suppressTrigger();
    this.shoulderAt = undefined;
    this.dx = this.dy = 0;
    this.center = false;
    if (this.buildHeld) this.bar.controls.select(this.bar.controls.gun);
    this.buildHeld = false;
  }
  suppressTrigger() {
    this.fire = this.tap = false;
    this.action = 0;
    this.suppress = true;
  }
  startCursor(distant: boolean) {
    this.cursor = distant ? { x: 54, y: -36 } : { x: 36, y: 0 };
  }
  private menu(press: (index: number) => boolean) {
    if (!el("hud").hidden && el("overlay").hidden) {
      if (press(MENU)) click("pause");
      if (press(14)) click("watch-prev");
      if (press(15)) click("watch-next");
      return;
    }
    const root = el("overlay").hidden ? el("home") : el("panel");
    const buttons = [...root.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].filter(
      (b) => b.getClientRects().length,
    );
    if (!buttons.length) return;
    const target = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = press(12) || press(14) ? -1 : press(13) || press(15) ? 1 : 0;
    if (step) buttons[(target < 0 ? 0 : target + step + buttons.length) % buttons.length].focus();
    else if (press(B) || press(MENU))
      root
        .querySelector<HTMLElement>(
          '[data-act="resume"], [data-act="back"], [data-act="cancel"], [data-act="field-close"], [data-act="scores-close"]',
        )
        ?.click();
    else if (press(A)) (buttons[target] ?? root.querySelector<HTMLElement>('[data-act="solo"]'))?.click();
  }
  menuPress(index: number, held: boolean[]) {
    // Keep a held button from triggering a second action on the next screen.
    this.index = index;
    this.previous = held;
    this.activate();
    this.menu((i) => held[i]);
  }
  poll(now: number, player?: Player) {
    if (!this.available || document.hidden || !document.hasFocus()) return;
    const dt = Math.max(0.001, Math.min(0.045, (now - this.lastPoll) / 1000));
    this.lastPoll = now;
    let pads;
    try {
      pads = navigator.getGamepads();
    } catch {
      this.available = false;
      this.deactivate();
      return;
    }
    const pad =
      pads[this.index] ??
      Array.from(pads).find(
        (p) =>
          p?.connected &&
          p.mapping === "standard" &&
          (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.4)),
      );
    if (!pad?.connected || pad.mapping !== "standard") {
      this.index = -1;
      this.previous = [];
      return this.deactivate();
    }
    if (this.index !== pad.index) {
      this.index = pad.index;
      this.previous = [];
    }
    const old = this.previous;
    const held = pad.buttons.map((b, i) => b.pressed || ((i === LT || i === RT) && b.value > 0.45));
    const press = (i: number) => held[i] && !old[i];
    const release = (i: number) => !held[i] && old[i];
    this.previous = held;
    const [mx = 0, my = 0, ax = 0, ay = 0] = pad.axes;
    const bar = this.bar;
    if (!this.active) {
      if (
        !held.some((_, i) => press(i)) &&
        Math.max(Math.abs(mx), Math.abs(my), Math.abs(ax), Math.abs(ay)) < 0.4
      )
        return;
      this.activate();
    }
    if (bar.bird.open) {
      const bird = bar.bird;
      if (press(B) || press(VIEW) || press(MENU)) return bird.close();
      if (press(LB)) bird.select("Attack");
      if (press(RB)) bird.select("Defend");
      if (press(12) || press(13) || press(14) || press(15))
        bird.move(+press(15) - +press(14), +press(13) - +press(12));
      bird.moveStick(mx, my, dt);
      if (press(A)) bird.issue();
      return;
    }
    if (!player || !bar.active()) return this.menu(press);
    if (press(VIEW)) return bar.bird.show(true);
    if (press(MENU)) return click("pause");
    if (press(A) && !bar.picking) click("skip");
    this.dx = Math.abs(mx) > 0.36 ? Math.sign(mx) : 0;
    this.dy = Math.abs(my) > 0.36 ? Math.sign(my) : 0;
    if (!held[LT] && this.buildHeld) {
      this.buildHeld = false;
      if (bar.marking) bar.controls.select(bar.controls.gun);
      else bar.fight();
    }
    if (press(B)) {
      this.shoulderAt = undefined;
      bar.cancel();
      this.suppressTrigger();
      return;
    }
    if (press(LT) && !bar.marking) {
      this.buildHeld = true;
      bar.build();
    }
    if (press(Y)) {
      bar.toggleMap();
      this.shoulderAt = undefined;
    }
    if (press(X) && !bar.wheel.open) bar.swap();
    if (press(LB)) bar.cycle(-1);
    if (press(RB) && !bar.wheel.open) this.shoulderAt = now;
    if (this.shoulderAt !== undefined) {
      if (held[RB] && now - this.shoulderAt >= 180) {
        bar.wheel.show("pad");
        bar.wheel.point(ax, ay, 0.43);
      }
      if (release(RB)) {
        // Keep the last direction when the stick springs back in this frame.
        if (bar.wheel.usingPad) {
          bar.wheel.close(true);
          this.center = true;
          this.suppressTrigger();
        } else bar.cycle(1);
        this.shoulderAt = undefined;
      }
    }
    if (!held[RT]) this.suppress = false;
    if (bar.wheel.open) {
      this.suppressTrigger();
      return;
    }
    const length = Math.hypot(ax, ay);
    if (length < 0.21) this.center = false;
    const pointing = bar.marking || bar.controls.build || isLob(bar.controls.slot);
    if (!this.center && length > 0.21) {
      if (!pointing) this.aim = { x: ax / length, y: ay / length };
      else this.moveCursor(player, ax, ay, length, dt);
    }
    this.fire = (!pointing || (!bar.marking && bar.controls.slot === LAUNCHER)) && !this.suppress && held[RT];
    if (press(RT) && !this.suppress) {
      if (bar.marking) bar.placeMarker(this.target(player)!);
      else if (bar.controls.build) this.action = bar.controls.salvage ? 2 : 1;
      else if (bar.controls.slot === GRENADE) this.action = 3;
      else this.tap = true;
    }
  }
  private moveCursor(player: Player, x: number, y: number, length: number, dt: number) {
    const { arena, build } = this.bar.controls;
    const near = build && !this.bar.marking;
    const speed = (near ? 104 : 200) * dt * Math.pow(Math.min(1, (length - 0.21) / 0.79), 1.25);
    const c = this.cursor;
    c.x += (speed * x) / length;
    c.y += (speed * y) / length;
    const scale = Math.max(1, Math.hypot(c.x, c.y) / (near ? BUILD_RANGE - 3 : 360));
    const top = arena.worldPoint(12, el("wave").getBoundingClientRect().bottom + 14);
    const bottom = arena.worldPoint(innerWidth - 12, this.bar.equipment.getBoundingClientRect().top - 14);
    c.x = Math.min(bottom.x - player.x, Math.max(top.x - player.x, c.x / scale));
    c.y = Math.min(bottom.y - player.y, Math.max(top.y - player.y, c.y / scale));
  }
  target(player: Player) {
    if (this.bar.marking)
      return { x: Math.round(player.x + this.cursor.x), y: Math.round(player.y + this.cursor.y) };
    if (!this.bar.controls.build && !isLob(this.bar.controls.slot))
      return { x: player.x + this.aim.x * 60, y: player.y + this.aim.y * 60 - 7 };
  }
  command(consume: boolean) {
    const cmd = idle();
    cmd.slot = this.bar.controls.slot;
    cmd.dx = this.dx;
    cmd.dy = this.dy;
    if (this.bar.picking) return cmd;
    const pointing = this.bar.controls.build || isLob(cmd.slot);
    cmd.ax = Math.round(pointing ? this.cursor.x : this.aim.x * 320);
    cmd.ay = Math.round(pointing ? this.cursor.y : this.aim.y * 320);
    cmd.fire = (!pointing || cmd.slot === LAUNCHER) && (this.fire || this.tap) ? 1 : 0;
    if (consume) {
      cmd.action = this.action;
      this.action = 0;
      this.tap = false;
    }
    return cmd;
  }
}
