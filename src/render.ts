import { barrel, drawHeld, drawUziTracer, tracerMs } from "./held.ts";
import { actors as art, drawActor } from "./actor-sheet.ts";
import { autoPreset, outfits, presets, survivorKind, type Preset } from "./survivors.ts";
import { bearing, chargeBearing, chargePose, Headings } from "./facing.ts";
import {
  colossusPreview,
  idleFrame,
  leftStep,
  rightStep,
  gait,
  windup,
  strike,
  dazedFrame,
} from "./sprite-layout.ts";
import { roleSprite, type Role } from "./roles.ts";
import {
  ARMOR_PLATE,
  BUILD_RANGE,
  gore,
  COLS,
  Game,
  H,
  HZ,
  MAX_ARMOR,
  REVIVE_TICKS,
  S,
  W,
  defenseSlots,
  GRENADE,
  LAUNCHER,
  isLob,
  SHOTGUN,
  SNIPER,
  BAZOOKA,
  BLAST_WALL,
  SNARE,
  TURRET,
  MINIGUN,
  FLAMETHROWER,
  UZI,
  coord,
  wallCell,
  equipment,
  grenadeTarget,
  grid,
  isStructure,
  variants,
  type Command,
  type Effect,
  type Gun,
  type Plan,
  type Player,
  type Zombie,
  type Wall,
  type Structure,
} from "./game.ts";
import { cameraOrigin, canvasSize } from "./camera.ts";
import { surface, landscape, PAD } from "./scenery.ts";
import { defenses, turretBase, turretHead } from "./defenses.ts";
import { COLOSSUS, LASHER } from "./infected.ts";
import { charge, aimX, aimY, strideTicks } from "./charge.ts";
import {
  CRASH_MS,
  drawAlert,
  drawCracks,
  drawCrash,
  drawLane,
  drawRush,
  drawSparks,
  drawStars,
} from "./charge-effects.ts";
import { colors, undead, raised, snarl, chomp, dazed } from "./zombie-art.ts";
import { Bites, windingUp } from "./bite-effects.ts";
import { RescueArrow } from "./rescue.ts";
import { Motion } from "./motion.ts";
import { badges, type Badge, type Path } from "./connection.ts";
import { drawArc, drawBurst, drawFlight, drawMarker, drawRocket } from "./grenade-effects.ts";
import { drawCrates } from "./loot.ts";
import { drawFlame, FlameJet } from "./flame-effects.ts";

declare const __TEST__: boolean;

const body = [
  "    #####       ",
  "  ##hHHhh##     ",
  " #hHhHHhhh#     ",
  " #hhHhhhhhh#    ",
  " #rrrrrrrrr#    ",
  "##rRRRRRRRR#    ",
  "r##hskssssk#    ",
  "  #hkkss#ss#    ",
  "  #hkssskss#    ",
  "  #hhskkkk#     ",
  "  ##thhhh#      ",
  " #TtTTttt#      ",
  " #TttT#sss#     ",
  " #ttttksss#     ",
  "  #bbb####      ",
  "  #pPppp#       ",
  "  #pp#pp#       ",
  "  #h##hh#       ",
  "  ### ###       ",
];
// Keep the hats recognizable while the sheet loads or if it can't decode.
// The rows replace the top of the original 19-row body.
const hats: Partial<Record<Preset, string[]>> = {
  Echo: ["    #####", "  ##hHHhh##", " #hHhHHhhh#", " #hhHhhhhhh#", " #rrrrrrrrr#", "##rRRRRRRRR#", "r##h#######", "  #h#Rrr#Rr#"],
  Bolt: ["    ######", "  ##RRRrrr##", " #RRRrrr##r#", " #RRrrr#ww#r#", " #rrrrr#wR#r#", " #RRRRRR##RRR#", "  #hskssssk##"],
  Scout: [" #   #####", " r# #RRrrr##", " Rr#RRrrrrr#", " #Rr#rrrrrr#", "  #rrrRRRRrr##", " #RRRRrrrrrRRR#", "  #hskssssk##"],
  Nova: ["  #RRr##", " #Rrr#rrr##", " Rrr#RRRrrr#", " rr#RRrrrrr#", " r#Rrrrrrrr#", " #rr###rrrr#", "  #hskssssk#"],
  Frost: ["     #RR#", "     #Rr#", "   ##rrrr##", "  #RRRrrrrr#", "  #RRrrrrrr#", " #RRRRRRRRRR#", "  #hskssssk#"],
};
const ink = "#141424";
// Cache the outlined icons at the same pixel scale as the character art.
const blocks = new Map<Structure, HTMLCanvasElement>();
function blockSprite(layers: readonly (readonly [string, string])[]) {
  const c = surface(S, S);
  for (const [fill, d] of layers) {
    c.fillStyle = fill;
    c.fill(new Path2D(d));
  }
  return c.canvas;
}
for (const slot of defenseSlots) blocks.set(slot, blockSprite(defenses[equipment[slot].icon]));
const stand = blockSprite(turretBase);
const cannon = blockSprite(turretHead);
const turretViews = Array.from({ length: 16 }, (_, heading) => {
  const c = surface(20, 20);
  c.drawImage(stand, 4, 4);
  c.translate(9, 8);
  c.rotate((heading * Math.PI) / 8);
  c.drawImage(cannon, -5, -4);
  return c.canvas;
});
const markers = new Map(
  Object.values(badges).map((badge) => {
    const c = surface(13, 13);
    const shape = new Path2D(badge.shape);
    c.translate(1, 1);
    c.strokeStyle = ink;
    c.lineWidth = 2;
    c.stroke(shape);
    c.fillStyle = badge.color;
    c.fill(shape);
    return [badge, c.canvas] as const;
  }),
);
const READY = 2,
  ATTACK = 3,
  DAZED = 4;
function sprite(kind: number, flip: boolean, stride: number, flash: boolean) {
  const preset = kind < 0 ? presets[-kind - 1] : undefined;
  const hero = preset && outfits[preset];
  const [g, G, h, t, T] = colors[Math.max(0, kind)];
  const pal: Record<string, string> = hero
    ? {
        "#": ink,
        h: hero.hair,
        H: hero.tuft,
        k: hero.tan,
        s: hero.skin,
        r: hero.band,
        R: hero.bandLight,
        w: "#fff9e0",
        b: "#92543a",
        t: hero.jacket,
        T: hero.edge,
        p: "#282438",
        P: "#604757",
      }
    : {
        "#": ink,
        h,
        H: h,
        g,
        G,
        t,
        T,
        p: "#3d3748",
        P: "#5b5467",
        e: "#ffb128",
        E: "#fffcbd",
        w: "#fff2cc",
        a: "#cfaa7f",
        n: "#f6ff90",
        C: "#49516a",
        c: "#8297a4",
        R: "#ed3830",
        r: "#711634",
      };
  const big = kind === COLOSSUS;
  const width = big ? 42 : 21,
    height = big ? 48 : 24;
  const ctx = surface(width, height);
  if (flip) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  const ready = stride === READY,
    attacking = stride === ATTACK;
  const hat = preset && hats[preset];
  const grid = hero
    ? body
    : big && stride === DAZED
      ? dazed
      : big && ready
        ? raised
        : kind === 0 && ready
          ? snarl
          : kind === 0 && attacking
            ? chomp
            : undead[kind];
  if (ready || attacking || stride === DAZED) stride = 0;
  const offset = hero ? 4 : Math.ceil((width - Math.max(...grid.map((row) => row.length))) / 2);
  if (attacking) {
    // A one-pixel rim keeps the lunging attacker visible in a packed group.
    ctx.fillStyle = "#ff482f";
    grid.forEach((row, j) => {
      for (let i = 0; i < row.length; i++)
        if (row[i] === "#") ctx.fillRect(i + offset - 1, height - 3 - grid.length + j, 3, 3);
    });
  }
  grid.forEach((original, j) => {
    const row = hat?.[j] ?? original;
    const foot = j >= grid.length - 3;
    for (let i = 0; i < row.length; i++) {
      const mark = row[i];
      if (!pal[mark]) continue;
      ctx.fillStyle = flash && mark !== "#" ? "#ffedbc" : pal[mark];
      const dx = i + offset;
      const off = foot && stride ? (dx <= Math.floor(width / 2) ? -stride : stride) : 0;
      const hand = big ? j >= 19 && dx < width / 4 : j >= grid.length - 6 && dx > 12;
      const curl = kind === LASHER && (mark === "T" || mark === "t" || mark === "#") && (dx < 4 || dx > 15);
      const flail = ready && curl ? -1 : !hero && (hand || curl) ? stride : 0;
      ctx.fillRect(dx + off, height - 2 - grid.length + j + flail - (stride && !foot ? 1 : 0), 1, 1);
    }
  });
  return ctx.canvas;
}
const sheets = new Map<number, HTMLCanvasElement>();
const gallery = new Map<number, HTMLCanvasElement>();
const walkingPose = (step: number) => (step === 1 ? leftStep : step === -1 ? rightStep : idleFrame);
export function pose(kind: number, face: number, step: number, flash: boolean) {
  const key = kind * 32 + (face < 0 ? 16 : 0) + (step + 1) * 2 + Number(flash);
  // Static thumbnails for the field guide and article. Gameplay draws
  // directly from the sheet without creating canvases per actor.
  if (art) {
    if (!gallery.has(key)) {
      const angle = face < 0 ? 5 : 3;
      const frame =
        step === READY ? windup : step === ATTACK ? strike : step === DAZED ? dazedFrame : walkingPose(step);
      const { width, height, foot } = colossusPreview;
      const c = kind === COLOSSUS ? surface(width, height) : surface(30, 34);
      if (kind === COLOSSUS) drawActor(c, art, kind, frame, angle, flash, width >> 1, foot);
      else drawActor(c, art, kind, frame, angle, flash, 15, 29);
      gallery.set(key, c.canvas);
    }
    return gallery.get(key)!;
  }
  if (!sheets.has(key)) sheets.set(key, sprite(kind, face < 0, step, flash));
  return sheets.get(key)!;
}
// Stamp a small prepainted patch for each casualty, even during a chain.
const splashes = Array.from({ length: 10 }, (_, i) => {
  const c = surface(23, 13);
  for (let j = 0; j < 20; j++) {
    c.fillStyle = i < 8 ? (j % 3 ? "#652435ad" : "#922631c0") : "#543627";
    c.fillRect(
      Math.floor(Math.random() * 18),
      Math.floor(Math.random() * 10),
      1 + Math.floor(Math.random() * 5),
      1 + Math.floor(Math.random() * 3),
    );
  }
  return c.canvas;
});
type Particle = { x: number; y: number; vx: number; vy: number; color: string; size: number; life: number };
type Streak = { mine: boolean; x: number; y: number; tx: number; ty: number; end: number; gun: Gun | typeof TURRET };
type Float = { x: number; y: number; color: string; msg: string; start: number };
type Burst = { x: number; y: number; start: number };
type Tumble = Burst & { dx: number; dy: number; kind: number };
type PlayerTag = {
  id: number;
  x: number;
  y: number;
  color: string;
  badge?: Badge;
  role?: Role;
};

// Use the same positions as the sprites, including interpolation and knockback.
// A vertical pass must not swap sides when the players change drawing order.
function tagShift(tag: PlayerTag, others: PlayerTag[], half: number) {
  let left = 0,
    right = 0;
  for (const other of others) {
    if (tag === other) continue;
    const dx = tag.x - other.x;
    const gap = Math.abs(dx);
    // Leave ten pixels for the next head. Ease labels back to the center
    // as players separate into different rows, one tile apart.
    const room = Math.min(Math.floor(gap / 2), gap - 10);
    const clear = Math.max(0, Math.abs(tag.y - other.y) - 12) * 5;
    const limit = Math.max(0, half - room - clear);
    // Prefer opposite sides by player ID in the same column. Blend across
    // one tile so moving horizontally can't flip a label in a single frame.
    const side = 2 * (dx + (tag.id < other.id ? S : -S));
    const shift = Math.max(-limit, Math.min(limit, side));
    left = Math.min(left, shift);
    right = Math.max(right, shift);
  }
  return left + right;
}

export class Arena {
  canvas: HTMLCanvasElement;
  private viewWidth = 0;
  private cropTop = 0;
  private viewHeight = 0;
  areaOverlay?: (c: CanvasRenderingContext2D, layer: "ground" | "labels") => void;
  // Only the standalone sprite benchmark replaces the charging giant.
  declare chargeSprite?: (z: Zombie, target: number) => HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  private scenery: ReturnType<typeof landscape>;
  get ground() {
    return this.scenery().canvas;
  }
  groundVersion = 0;
  stains = surface(W, H);
  x = 0;
  y = 0;
  particles: Particle[] = [];
  streaks: Streak[] = [];
  private jets: FlameJet[] = [];
  flameVolume = 0;
  labels: Float[] = [];
  bursts: (Burst & { radius: number })[] = [];
  tumbles: Tumble[] = [];
  private crashes: Burst[] = [];
  private airborne = new Map<number, number>();
  readonly bites = new Bites();
  readonly rescue = new RescueArrow();
  flash = 0;
  shake = 0;
  last = 0;
  aim = new Map<number, { x: number; y: number; until: number; gun: Gun }>();
  private turretAim = new Map<number, number>();
  readonly motion = new Motion();
  private headings = new Headings();
  visible(e: Effect) {
    const pad = e.radius ?? 80,
      x = e.tx ?? e.x,
      y = e.ty ?? e.y;
    return (
      Math.max(e.x, x) >= this.x - pad &&
      Math.min(e.x, x) <= this.x + this.canvas.width + pad &&
      Math.max(e.y, y) >= this.y - pad &&
      Math.min(e.y, y) <= this.y + this.canvas.height + pad
    );
  }
  private dense = false;
  private tracerBudget = 0;
  beginEffects(players: number) {
    this.dense = players > 12;
    this.tracerBudget = players > 80 ? 8 : 16;
  }
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private lens?: CanvasRenderingContext2D;
  constructor(canvas: HTMLCanvasElement, lens?: HTMLCanvasElement, scenery = landscape()) {
    this.scenery = scenery;
    if (lens) {
      lens.width = lens.height = S * 3;
      this.lens = lens.getContext("2d", { alpha: false })!;
    }
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.resize();
  }
  resize() {
    this.rescue.resize();
    this.viewWidth = this.canvas.parentElement?.clientWidth || window.innerWidth;
    // Give the player room above the two rows on short phones. Extend the
    // canvas upward so the network camera and rendering keep the same center.
    const height = window.innerHeight;
    const touch = matchMedia("(pointer: coarse)").matches;
    const landscape = this.viewWidth > height;
    this.cropTop = touch ? Math.max(0, Math.min(landscape ? 58 : 88, (720 - height) * 0.6)) : 0;
    this.viewHeight = height + this.cropTop;
    this.canvas.style.top = -this.cropTop + "px";
    this.canvas.style.height = this.viewHeight + "px";
    const scale = touch && landscape ? Math.max(1.05, Math.min(4.5, (height - 190) / (10 * S))) : 4.5;
    [this.canvas.width, this.canvas.height] = canvasSize(this.viewWidth, this.viewHeight, scale);
    this.ctx.imageSmoothingEnabled = false;
    // Snap to the new center on the first frame. Easing from the old size
    // can move the tapped tile between a placement and the next tap.
    this.last = 0;
  }
  reset() {
    if (this.lens) this.lens.canvas.hidden = true;
    this.motion.reset();
    this.stains.clearRect(0, 0, W, H);
    this.aim.clear();
    this.turretAim.clear();
    this.jets.length = this.flameVolume = 0;
    this.headings.reset();
    this.particles = [];
    this.streaks = [];
    this.labels = [];
    this.bursts = [];
    this.tumbles = [];
    this.crashes = [];
    this.airborne.clear();
    this.bites.clear();
    this.rescue.target = undefined;
    this.last = 0;
    this.flash = 0;
    this.shake = 0;
  }
  screenPoint(x: number, y: number) {
    return {
      x: Math.round(((x - this.x) * this.viewWidth) / this.canvas.width),
      y: Math.round(((y - this.y) * this.viewHeight) / this.canvas.height - this.cropTop),
    };
  }
  worldPoint(clientX: number, clientY: number) {
    return {
      x: Math.round((clientX * this.canvas.width) / this.viewWidth + this.x),
      y: Math.round(((clientY + this.cropTop) * this.canvas.height) / this.viewHeight + this.y),
    };
  }
  private focusedId = 0;
  focus(p: Pick<Player, "id" | "x" | "y">, dt: number) {
    const vw = this.canvas.width,
      vh = this.canvas.height;
    const tx = cameraOrigin(Math.round(p.x), vw, W),
      ty = cameraOrigin(Math.round(p.y) - 6, vh, H);
    // Ease toward the player without moving the crosshair when standing still.
    const blend = this.last && this.focusedId === p.id ? Math.min(1, dt / 60) : 1;
    this.focusedId = p.id;
    this.x = Math.round(this.x + (tx - this.x) * blend);
    this.y = Math.round(this.y + (ty - this.y) * blend);
    if (Math.abs(this.x - tx) < 4) this.x = tx;
    if (Math.abs(this.y - ty) < 4) this.y = ty;
  }
  private tracer(e: Effect, own: number, x: number, y: number, now: number) {
    if (this.dense && e.who !== own && this.tracerBudget-- <= 0) return;
    if (this.streaks.length >= 100) this.streaks.shift();
    this.streaks.push({
      mine: e.who === own,
      gun: e.gun!,
      x,
      y,
      tx: e.tx!,
      ty: e.ty! - 8,
      end: now + tracerMs,
    });
  }
  impact(e: Effect, own: number) {
    const now = performance.now(),
      { x, y, type } = e;
    if (type === "pickup") {
      if (e.who !== own) return;
      // On the smallest phones the map sits lower, beside the floating text.
      const center = this.viewWidth <= 370 ? Math.min(x, this.x + Math.round(this.canvas.width * 0.44)) : x;
      if (e.msg) this.labels.push({ x: center, y: y - 16, msg: e.msg, start: now, color: "#fff293" });
      if (e.armor)
        this.labels.push({
          x: center,
          y: y - (e.msg ? 28 : 16),
          start: now,
          color: "#89eaff",
          msg: e.armor === "upgrade" ? "+" + ARMOR_PLATE + " max armor" : "Armor repaired",
        });
      return;
    }
    if (type === "ouch" && e.kind === COLOSSUS && e.who && !this.reduced) this.airborne.set(e.who, now);
    if (type === "ouch" || type === "down" || type === "turretStrike") this.bites.add(e, own, now);
    if (type === "burst") {
      if (this.bursts.length >= 24) this.bursts.shift();
      this.bursts.push({ x, y, start: now, radius: e.radius! });
      if (e.msg && this.labels.length < 12)
        this.labels.push({ x, y: y - 10, msg: e.msg, start: now, color: "#ffe077" });
      if (
        e.radius !== gore.radius &&
        x >= this.x &&
        x <= this.x + this.canvas.width &&
        y >= this.y &&
        y <= this.y + this.canvas.height
      )
        this.shake = now + 140;
      return;
    }
    if (type === "kill" && e.burst && !this.reduced && this.tumbles.length < 32) {
      const a = Math.atan2(y - e.burst.ty, x - e.burst.tx) + Math.random() * 0.6 - 0.3;
      const distance = 25 + Math.random() * 35;
      this.tumbles.push({
        x,
        y,
        start: now,
        kind: e.kind!,
        dx: Math.cos(a) * distance,
        dy: Math.sin(a) * distance,
      });
    }
    if (type === "place" || type === "break" || type === "remove")
      this.turretAim.delete(grid(x) + COLS * grid(y));
    if (type === "fire") {
      if (e.gun === TURRET) {
        // A confirmed tracer turns only the mount, never the builder.
        const pivotX = x - 1,
          pivotY = y - 2;
        const heading = bearing(e.tx! - pivotX, e.ty! - 8 - pivotY);
        this.turretAim.set(grid(x) + COLS * grid(y), heading);
        const angle = (heading * Math.PI) / 8;
        const muzzleX = pivotX + Math.round(7 * Math.cos(angle)),
          muzzleY = pivotY + Math.round(7 * Math.sin(angle));
        return this.tracer(e, own, muzzleX, muzzleY, now);
      }
      const dx = e.tx! - x,
        dy = e.ty! - y,
        len = Math.hypot(dx, dy) || 1;
      if (e.gun === FLAMETHROWER) {
        const previous = this.aim.get(e.who!);
        const jet = previous instanceof FlameJet ? previous : new FlameJet();
        jet.pulse(now, dx / len, dy / len);
        this.aim.set(e.who!, jet);
        return;
      }
      if (!e.pellet) this.aim.set(e.who!, { x: dx / len, y: dy / len, until: now + 140, gun: e.gun! });
      if (e.who === own && (e.gun === SHOTGUN || e.gun === BAZOOKA || e.gun === SNIPER || e.gun === LAUNCHER))
        this.shake = now + 65;
      if (e.gun === BAZOOKA || e.gun === LAUNCHER) return;
      const tip = barrel(e.gun!, bearing(dx, dy), dx / len, dy / len, len);
      return this.tracer(e, own, x + tip.x, y - 8 + tip.y, now);
    }
    const blocked = e.armor === "block" || e.armor === "depleted";
    const blood = type === "kill" || type === "hit" || type === "ouch" || type === "down";
    if ((type === "ouch" || type === "down") && e.who === own) {
      if (e.armor && type !== "down")
        this.labels.push({
          x,
          y: y - 16,
          start: now,
          color: "#89eaff",
          msg: e.armor === "block" ? "Blocked" : "Armor broken!",
        });
      if (!blocked) {
        this.flash = now + 350;
        this.shake = now + 115;
      }
    }
    if (type === "kill" || type === "break") {
      const stamp = blood ? (x * 7 + y * 13 + (x >> 3)) & 7 : 8 + ((x + y) & 1);
      this.stains.drawImage(splashes[stamp], x - 9, y - 5);
    }
    // A single blast can open both sides of an area boundary. Suppress
    // overlapping warnings when the second area reports its own damage.
    if (
      type === "break" &&
      e.burst &&
      this.labels.some((a) => a.msg === "Breach!" && (a.x - x) ** 2 + (a.y - y) ** 2 <= (6 * S) ** 2)
    )
      return;
    if (this.dense && type === "barricade") return;
    if (["barricade", "repair", "remove", "revive", "break"].includes(type)) {
      const message: Record<string, string> = {
        barricade: "+1 barricade",
        repair: "Repaired",
        remove: "Removed",
        revive: "Revived",
        break: "Breach!",
      };
      this.labels.push({
        x,
        y,
        msg: e.msg ?? message[type],
        color: type === "break" ? "#ff7155" : "#ffd45d",
        start: now,
      });
    }
    if (type === "crash") {
      if (this.crashes.length >= 8) this.crashes.shift();
      this.crashes.push({ x, y, start: now });
      if (this.visible(e)) this.shake = now + 145;
      return;
    }
    if (type === "slam" && this.visible(e)) this.shake = now + 95;
    if (!blood && !["place", "remove", "break", "repair", "slam", "chip", "shatter"].includes(type)) return;
    const colors = blocked
      ? ["#aefaff", "#50c2ff", "#3587ee", "#ffffff"]
      : blood
        ? ["#ec4d34", "#af1e2d", "#711933", "#ff9255"]
        : ["#ffc969", "#ed9852", "#9d5234"];
    for (
      let i = 0;
      i < (e.burst ? 3 : type === "kill" || type === "break" || type === "slam" || type === "shatter" ? 12 : 5);
      i++
    ) {
      this.particles.push({
        x,
        y: y - 5,
        vx: Math.random() * 2.5 - 1.25,
        vy: -Math.random() * 2,
        life: now + 140 + Math.random() * 170,
        size: Math.random() < 0.5 ? 1 : 2,
        color: colors[i % colors.length],
      });
    }
    if (this.particles.length > 320) this.particles.splice(0, this.particles.length - 320);
  }
  drawWall(w: Wall, tick: number) {
    const c = this.ctx,
      x = w.x * S + (w.pressure && !this.reduced ? 1 : 0),
      y = w.y * S;
    c.fillStyle = "#14142180";
    c.fillRect(x + 1, y + 2, S, S);
    if (w.kind === TURRET) c.drawImage(turretViews[this.turretAim.get(wallCell(w)) ?? 0], x - 4, y - 4);
    else c.drawImage(blocks.get(w.kind)!, x, y);
    if (w.kind === SNARE) return; // The captive carries the jaws and the wear bar.
    const health = w.hp / equipment[w.kind].hp;
    if (health < 0.66 && w.kind !== TURRET) {
      c.fillStyle = ink;
      c.fillRect(x + 5, y + 1, 2, 3);
      c.fillRect(x + 6, y + 4, 2, 2);
      if (health < 0.33) c.fillRect(x + 4, y + 6, 3, 5);
    }
    if (w.fuse && (this.reduced || (w.fuse - tick) % 4 < 2)) {
      c.fillStyle = "#ffeb81cb";
      c.fillRect(x + 1, y + 1, S - 2, S - 2);
    }
    if (w.fuse || health < 0.95) {
      const remaining = w.fuse ? (w.fuse - tick) / equipment[BLAST_WALL].fuse : health;
      c.fillStyle = ink;
      c.fillRect(x, y - 3, S, 3);
      c.fillStyle = health < 0.35 ? "#fe593c" : "#ffcb48";
      c.fillRect(x + 1, y - 2, Math.ceil((S - 2) * Math.max(0, remaining)), 1);
    }
  }
  private drawSnare(x: number, y: number, hp: number) {
    // Close the steel jaws around the ankles, in front of the sprite.
    const c = this.ctx;
    c.fillStyle = ink;
    c.fillRect(x - 7, y - 2, 14, 6);
    c.fillRect(x - 5, y - 4, 3, 3);
    c.fillRect(x + 2, y - 4, 3, 3);
    c.fillStyle = "#7897aa";
    c.fillRect(x - 6, y - 1, 12, 4);
    c.fillStyle = "#dafaff";
    c.fillRect(x - 5, y - 1, 10, 1);
    c.fillRect(x - 4, y - 3, 1, 2);
    c.fillRect(x + 3, y - 3, 1, 2);
    c.fillStyle = ink;
    c.fillRect(x - 3, y - 1, 6, 4);
    c.fillRect(x - 9, y + 4, 18, 4);
    c.fillStyle = "#ffca52";
    c.fillRect(x - 2, y, 4, 2);
    const remaining = hp / equipment[SNARE].hp;
    if (remaining < 0.25) c.fillStyle = "#ff7659";
    c.fillRect(x - 8, y + 5, Math.ceil(16 * remaining), 2);
  }
  private drawPlan(plan: Plan, salvage: boolean, drawing = false) {
    const c = this.ctx,
      x = plan.x * S,
      y = plan.y * S;
    // A row skips existing blocks, including the one just placed under the pointer.
    const covered = drawing && plan.existing && !plan.existing.fuse;
    const blocked = plan.error && !covered;
    const color = blocked ? "#ff735e" : salvage ? "#ffcb58" : "#72ffb9";
    if (!blocked && !plan.existing) {
      c.globalAlpha = 0.78;
      c.drawImage(blocks.get(plan.kind)!, x, y);
      c.globalAlpha = 1;
    }
    c.fillStyle = color + (blocked ? "66" : "26");
    c.fillRect(x, y, S, S);
    c.strokeStyle = color;
    c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, S - 1, S - 1);
    if (blocked || salvage || (plan.existing && !covered)) {
      c.fillStyle = ink;
      c.fillRect(x + 2, y + 4, 8, 4);
      c.fillStyle = color;
      c.fillRect(x + 3, y + 5, 6, 2);
      if (!blocked && !salvage) c.fillRect(x + 5, y + 3, 2, 6);
    }
    return color;
  }
  private magnify(plan: Plan | undefined, color: string | undefined, shake: number) {
    const lens = this.lens;
    if (!lens) return;
    const el = lens.canvas;
    if (!plan || !color) {
      if (!el.hidden) el.hidden = true;
      return;
    }
    // Copy the actual preview and its eight neighbors. A separate layer keeps
    // the tile visible over the countdown without intercepting touch events.
    const x = coord(plan.x) - this.x + shake,
      y = coord(plan.y) - this.y;
    const crop = el.width;
    lens.fillStyle = ink;
    lens.fillRect(0, 0, crop, crop);
    lens.drawImage(this.canvas, x - crop / 2, y - crop / 2, crop, crop, 0, 0, crop, crop);
    const px = (x * this.viewWidth) / this.canvas.width;
    const py = (y * this.viewHeight) / this.canvas.height - this.cropTop;
    const size = 96,
      gap = 46;
    let left = Math.max(6, Math.min(px - size / 2, this.viewWidth - size - 6));
    let top = py - gap - size;
    if (top < 54) {
      left = px > this.viewWidth / 2 ? px - gap - size : px + gap;
      top = Math.max(54, Math.min(py - size / 2, window.innerHeight - 124 - size));
    }
    el.style.transform = "translate(" + Math.round(left) + "px," + Math.round(top) + "px)";
    el.style.borderColor = color;
    if (el.hidden) el.hidden = false;
  }
  draw(
    g: Game,
    own: number,
    input: Command,
    preview: {
      touch: boolean;
      targeting: boolean;
      magnify?: boolean;
      picking?: boolean;
      controller?: boolean;
      salvage: boolean;
      drawing?: boolean;
      plan?: Plan;
      watching?: Player;
    },
    now: number,
    age: number,
    paused: boolean,
    pathFor: (id: number) => Path,
    labelFor: (id: number) => string,
    predicted?: Player,
    guest = false,
    roleFor?: (id: number) => Role,
    presetFor: (id: number) => Preset = autoPreset,
  ) {
    const { touch, targeting, salvage, plan, watching } = preview;
    const dt = this.last ? Math.max(0, Math.min(50, now - this.last)) : 16;
    const viewer = predicted ?? g.w.players.find((p) => p.id === own) ?? g.w.players[0];
    if (!viewer) return;
    const local = watching ?? viewer;
    const w = g.w,
      c = this.ctx,
      V = this.canvas.width,
      U = this.canvas.height;
    const dense = w.players.length > 12,
      crowded = w.players.length > 80;
    const time = this.motion.advance(w.tick, w.players.length, now, age, guest, paused);
    const center = watching
      ? this.motion.position(-1, watching)
      : predicted
        ? this.motion.follow(
            viewer,
            this.last && !paused && this.focusedId === viewer.id ? now - this.last : 0,
          )
        : viewer;
    this.focus(center, dt);
    this.last = now;
    const sx = now < this.shake && !this.reduced ? Math.round(Math.random() * 4 - 2) : 0;
    c.setTransform(1, 0, 0, 1, -this.x + sx, -this.y);
    const ground = this.scenery();
    if (ground.update(w.propDamage)) this.groundVersion++;
    c.drawImage(ground.canvas, -PAD, -PAD);
    c.drawImage(this.stains.canvas, 0, 0);
    if (this.crashes.length) {
      this.crashes = this.crashes.filter((f) => now - f.start < CRASH_MS);
      for (const f of this.crashes) drawCracks(c, f.x, f.y, now - f.start, this.reduced);
    }
    this.areaOverlay?.(c, "ground");
    this.bursts = this.bursts.filter((f) => now - f.start < 490);
    for (const f of this.bursts) drawBurst(c, f.x, f.y, Math.max(0, now - f.start) / 490, f.radius, this.reduced);
    for (const wall of w.walls) {
      if (
        coord(wall.x) < this.x - 24 ||
        coord(wall.x) > this.x + V + 24 ||
        coord(wall.y) < this.y - 24 ||
        coord(wall.y) > this.y + U + 26
      )
        continue;
      this.drawWall(wall, w.tick);
      if (wall.fuse)
        drawMarker(
          c,
          coord(wall.x),
          coord(wall.y),
          Math.max(0, Math.min(1, 1 - (wall.fuse - time) / equipment[BLAST_WALL].fuse)),
        );
    }
    for (const f of this.crashes) drawCrash(c, f.x, f.y, now - f.start, this.reduced);
    const ax = local.x + input.ax,
      ay = local.y + input.ay;
    const aiming =
      touch && !paused && local.health > 0 && (input.fire === 1 || (targeting && input.slot === BAZOOKA));
    const lob = !preview.picking && isLob(input.slot) && !paused && (!touch || targeting) && local.health
      ? input.slot : undefined;
    const target = lob === undefined ? undefined : grenadeTarget(local, input, lob);
    if (target && lob !== undefined) {
      drawMarker(c, target.x, target.y, undefined, equipment[lob].radius);
      if (touch && lob === GRENADE) drawArc(c, center.x, center.y, target.x, target.y);
    }
    for (const f of w.grenades) {
      const { flight, radius } = equipment[f.kind];
      drawMarker(c, f.tx, f.ty, Math.max(0, Math.min(1, 1 - (f.end - time) / flight)), radius);
    }
    this.tumbles = this.tumbles.filter((f) => now - f.start < 460);
    for (const f of this.tumbles) {
      const t = Math.max(0, now - f.start) / 460;
      c.save();
      c.translate(Math.round(f.x + f.dx * t), Math.round(f.y + f.dy * t - 8 - 115 * t * (1 - t)));
      c.rotate(Math.sign(f.dx) * t * Math.PI * 1.6);
      c.globalAlpha = Math.min(1, (1 - t) * 3);
      if (art)
        drawActor(c, art, f.kind, leftStep, bearing(f.dx, f.dy), t < 0.09, 0, f.kind === COLOSSUS ? 19 : 9);
      else {
        const sprite = pose(f.kind, f.dx, 1, t < 0.09);
        c.drawImage(sprite, -Math.floor(sprite.width / 2), -Math.round((sprite.height * 7) / 12));
      }
      c.restore();
    }
    const building = !preview.picking && isStructure(input.slot) && !paused && local.health > 0;
    if (building) {
      c.save();
      c.strokeStyle = "#ffe18a88";
      c.lineWidth = 1;
      c.setLineDash([3, 5]);
      c.beginPath();
      c.arc(local.x, local.y, BUILD_RANGE, 0, Math.PI * 2);
      c.stroke();
      c.clip();
      c.setLineDash([]);
      c.beginPath();
      const left = local.x - BUILD_RANGE,
        top = local.y - BUILD_RANGE;
      for (let x = grid(left) * S; x <= local.x + BUILD_RANGE; x += S) {
        c.moveTo(x + 0.5, top);
        c.lineTo(x + 0.5, local.y + BUILD_RANGE);
      }
      for (let y = grid(top) * S; y <= local.y + BUILD_RANGE; y += S) {
        c.moveTo(left, y + 0.5);
        c.lineTo(local.x + BUILD_RANGE, y + 0.5);
      }
      c.strokeStyle = "#fff4ba27";
      c.stroke();
      c.restore();
      if (!salvage && plan?.kind === TURRET && (!plan.error || plan.existing)) {
        // Show coverage from the snapped tile. Scenery cuts the outline
        // using the same sight check as an actual shot.
        const x = coord(plan.x),
          y = coord(plan.y);
        c.save();
        c.beginPath();
        for (let i = 0; i < 128; i++) {
          const angle = (i * Math.PI) / 64,
            dx = Math.cos(angle),
            dy = Math.sin(angle);
          const reach = g.ray(x, y, dx, dy, equipment[TURRET].range);
          c.lineTo(x + reach * dx, y + reach * dy);
        }
        c.closePath();
        c.fillStyle = "#45ddff12";
        c.fill();
        c.lineWidth = 1;
        c.strokeStyle = "#6ef2ffd9";
        c.setLineDash([4, 2]);
        c.stroke();
        c.restore();
      }
    }
    const actors: Array<{ x: number; y: number; z?: (typeof w.zombies)[number]; p?: Player }> = [];
    for (const z of w.zombies) {
      // Keep the last stride at rush speed after impact. Switching to
      // walking speed before the first normal step would rewind the sprite.
      const sprinting = z.charge && (z.charge.phase !== "cooldown" || z.charge.turns === charge.cooldown);
      const duration = sprinting ? strideTicks(z.x + COLS * z.y - z.from) : variants[z.kind].stepTicks * 0.7;
      const frac = Math.min(1, Math.max(0, time - z.moved) / duration);
      const extra = z.kind === COLOSSUS ? S / 2 : 0;
      const x = Math.round(extra + coord(z.from % COLS) + (z.x - (z.from % COLS)) * S * frac);
      const fy = Math.floor(z.from / COLS);
      const y = Math.round(extra + coord(fy) + (z.y - fy) * S * frac);
      // The end of the lane can be on a narrow phone while the giant is
      // just outside the picture. Draw it before culling the sprite.
      // A smashed row makes plenty of debris. Keep floating text from
      // covering the monster, its warning, or the counterattack window.
      if (this.labels.length && sprinting)
        this.labels = this.labels.filter(
          (a) => a.msg !== "Breach!" || (a.x - x) ** 2 + (a.y - y) ** 2 > (5 * S) ** 2,
        );
      if (z.charge && "target" in z.charge) {
        const to = z.charge.target;
        drawLane(c, x, y, to, time, this.reduced);
        if (!this.reduced && z.charge.phase === "windup") drawSparks(c, x, y, z.delay);
        if (!this.reduced && z.charge.phase === "rush") drawRush(c, x, y, to, time);
      }
      // Include the charge alert above the shoulder spikes at the bottom edge.
      if (
        x < this.x - 16 - extra * 2 ||
        x > this.x + V + 16 + extra * 2 ||
        y < this.y - 6 - extra ||
        y > this.y + U + (z.kind === COLOSSUS ? 70 : 26)
      )
        continue;
      actors.push({ x, y, z });
    }
    for (let i = 0; i < w.players.length; i++) {
      const current = w.players[i],
        p = current.id === own ? viewer : current;
      if (p.x < this.x - 64 || p.x > this.x + V + 64 || p.y < this.y - 12 || p.y > this.y + U + 72) continue;
      const point = p === local ? center : p.id === own ? p : this.motion.position(i, p);
      actors.push({ x: Math.round(point.x), y: Math.round(point.y), p });
    }
    actors.sort((a, b) => a.y - b.y);
    // Other players can occupy the same footprint. Keep our sprite on top.
    if (dense) {
      const index = actors.findIndex((actor) => actor.p === local);
      if (index !== -1) actors.push(actors.splice(index, 1)[0]);
    }
    c.fillStyle = "#11132285";
    for (const { x, y, p, z } of actors) {
      if (z?.kind === COLOSSUS) {
        c.fillRect(x - 16, y - 6, 32, 12);
        c.fillRect(x - 11, y - 8, 22, 17);
        continue;
      }
      c.fillRect(x - 5, y - 2, p ? 15 : 12, 4);
      c.fillRect(x - 3, y + 2, 9, 1);
    }
    // Leave the shadow on the ground while the player's body follows
    // a short arc. Actual travel and collision come from the simulation.
    if (this.airborne.size) {
      const ms = (charge.throwSteps.length * 1000) / HZ;
      for (const [id, start] of this.airborne) if (now - start >= ms) this.airborne.delete(id);
      for (const a of actors) {
        if (!a.p?.health) continue;
        const start = this.airborne.get(a.p.id);
        if (start === undefined) continue;
        const u = Math.max(0, (now - start) / ms);
        a.y -= Math.round(44 * u * (1 - u));
      }
    }
    // Give the tallest headgear the same clearance as a tied headband.
    // Keep this constant through turns so labels and crowns don't bob.
    const headroom = art ? 4 : 0;
    const tags: PlayerTag[] = [];
    let hovered: PlayerTag | undefined;
    this.bites.expire(now);
    this.headings.begin();
    this.jets.length = this.flameVolume = 0;
    for (const { x, y, z, p } of actors) {
      if (z) {
        const big = z.kind === COLOSSUS;
        const trap = g.snareFor(z);
        const state = trap ? undefined : z.charge;
        const active = state && "target" in state ? state : undefined;
        const stunned = state?.phase === "dazed";
        const charging = active && active.phase !== "windup";
        const hit = trap || stunned || active ? undefined : this.bites.attacker(z);
        const period = variants[z.kind].stepTicks;
        const stride = w.tick - z.moved < period / 2 ? (Math.floor(z.moved / period) % 2 ? 1 : -1) : 0;
        const mx = z.x - (z.from % COLS),
          my = z.y - Math.floor(z.from / COLS);
        const waiting = !mx && !my;
        const preparing = !trap && !hit && !stunned && !this.reduced && z.delay > 0 && z.delay <= (big ? 9 : 5);
        const target = !active && (waiting || preparing) ? g.closerTurret(z) ?? local : local;
        const ready = active?.phase === "windup" || (preparing && (big || windingUp(g, z, target)));
        const dx = active ? aimX(active.target) - x : hit ? hit.dx : ready || waiting ? target.x - x : mx;
        const dy = active ? aimY(active.target) - y : hit ? hit.dy : ready || waiting ? target.y - y : my;
        let footX = x,
          footY = y + (big ? S / 2 : 0);
        if (hit && !this.reduced) {
          const age = Math.max(0, now - hit.start);
          const reach =
            (big ? 7 : z.kind === LASHER ? 2 : 4) * Math.min(1, 0.4 + age / 60, (230 - age) / 150);
          footX += Math.round(hit.dx * reach);
          footY += Math.round(hit.dy * reach);
        } else if (active && !this.reduced) {
          const lean = charging ? 5 : -2;
          footX += lean * Math.sign(dx);
          footY += lean * Math.sign(dy);
        } else if (ready && !big) {
          footX -= Math.sign(dx) * 2;
          footY -= 1;
        }
        if (art) {
          const angle = active ? chargeBearing(z, active, this.reduced) : bearing(dx, dy);
          const frame = active
            ? chargePose(z, active, this.reduced)
            : stunned
              ? dazedFrame
              : hit
                ? strike
                : ready
                  ? windup
                  : walkingPose(stride);
          drawActor(c, art, z.kind, frame, angle, z.hit > 0, footX, footY);
        } else {
          const image =
            typeof __TEST__ !== "undefined" && __TEST__ && active && this.chargeSprite
              ? this.chargeSprite(z, active.target)
              : pose(
                  z.kind,
                  dx,
                  stunned ? DAZED : hit || charging ? ATTACK : ready ? READY : stride,
                  z.hit > 0,
                );
          c.drawImage(image, footX - (image.width >> 1), footY - image.height + 3);
        }
        if (trap) this.drawSnare(footX, footY, trap.hp);
        if (big) {
          // Keep the bar clear of the tallest spine, even on an upward swing.
          const bar = art ? Math.min(y, footY - S / 2) - 13 : y;
          c.fillStyle = ink;
          c.fillRect(x - 17, bar - 38, 34, 5);
          c.fillStyle = "#592237";
          c.fillRect(x - 16, bar - 37, 32, 3);
          c.fillStyle = z.hit ? "#ffedbc" : "#fc4937";
          c.fillRect(x - 16, bar - 37, Math.ceil((32 * z.hp) / variants[COLOSSUS].hp), 3);
          c.fillStyle = ink;
          for (let t = -8; t < 16; t += 8) c.fillRect(x + t, bar - 37, 1, 3);
          if (state?.phase === "windup")
            drawAlert(c, x, bar, Math.max(0, Math.min(1, 1 - z.delay / charge.windup)));
          if (stunned) drawStars(c, x, bar, this.reduced ? 0 : time, z.delay);
        }
      } else if (p) {
        if (!p.health) {
          this.aim.delete(p.id);
          c.fillStyle = "#371d30";
          c.fillRect(x - 8, y - 6, 16, 6);
          c.fillStyle = "#ff5343";
          c.fillRect(x - 1, y - 16, 3, 9);
          c.fillRect(x - 4, y - 13, 9, 3);
          c.fillStyle = "#4bf790";
          c.fillRect(x - 8, y - 4, Math.floor((16 * p.revive) / REVIVE_TICKS), 2);
          if ((local.x - x) ** 2 + (local.y - y) ** 2 < 36 ** 2) this.text("Revive", x, y - 18, "#ffcee0");
          continue;
        }
        const my = p.id === own;
        const focused = p === local;
        const badge = my ? undefined : badges[pathFor(p.id)];
        const marker = focused || !badge ? "#ffdc62" : badge.color;
        if (dense && focused) {
          c.fillStyle = ink;
          c.fillRect(x - 11, y - 1, 22, 6);
          c.fillStyle = marker;
          c.fillRect(x - 10, y, 20, 4);
          c.fillRect(x - 7, y + 4, 14, 1);
        } else if (!crowded) {
          c.fillStyle = marker;
          c.fillRect(x - 7, y + 2, 14, 1);
          c.fillRect(x - 8, y + 1, 2, 1);
          c.fillRect(x + 6, y + 1, 2, 1);
        }
        let a = this.aim.get(p.id);
        if (a instanceof FlameJet) {
          // A last drop of fuel may already have selected another gun.
          const switched = my && input.slot !== FLAMETHROWER && input.fire !== 2 && p.fuel > 0;
          if (paused || w.intermission || a.until <= now || switched || (my && preview.picking)) {
            this.aim.delete(p.id);
            a = undefined;
          } else if (focused || this.jets.length < (crowded ? 8 : 16)) {
            if (my) a.follow(now, input, !touch && !preview.controller);
            a.px = x;
            a.py = y;
            a.strength = focused || !dense ? 1 : crowded ? 0.35 : 0.55;
            this.jets.push(a);
            this.flameVolume = Math.max(this.flameVolume, a.opacity(now) * (focused ? 1 : 0.4));
          }
        }
        const shot = a && a.until > now && (!(my && aiming) || a instanceof FlameJet) ? a : undefined;
        const { x: dx, y: dy } = this.headings.player(p, my ? input : undefined, shot);
        const angle = bearing(dx, dy);
        // The last shot may already have switched the active slot to another gun.
        const slot = a && a.until > now ? a.gun : my ? input.slot : p.slot;
        const remaining = a && !this.reduced && (!crowded || my) ? a.until - now : 0;
        const fullItem =
          !crowded || my || (a && a.until > now) || (p.x - local.x) ** 2 + (p.y - local.y) ** 2 < 64 ** 2;
        const behind = dy < 0 && 3 * dy * dy > dx * dx;
        if (fullItem && behind) drawHeld(c, slot, x, y, dx, dy, angle, remaining);
        const kind = survivorKind(presetFor(p.id));
        const step = Math.floor(p.walk / 6);
        const flash = p.inv > 0 && p.health < 100 && p.inv % 6 >= 3;
        if (art) drawActor(c, art, kind, gait[step], angle, flash, x, y);
        else c.drawImage(pose(kind, dx, [0, 1, 0, -1][step], flash), x - 10, y - 21);
        if (fullItem && !behind) drawHeld(c, slot, x, y, dx, dy, angle, remaining);
        if (dense) {
          if (!focused) {
            const tagY = y - headroom;
            // Preserve the link colour without covering the next row of
            // players. Aiming at someone reveals their name.
            c.fillStyle = ink;
            c.fillRect(x - 3, y + 1, 7, 3);
            c.fillStyle = marker;
            c.fillRect(x - 2, y + 2, 5, 1);
            const role = roleFor?.(p.id);
            const host = role === "host" || role === "both";
            if (host) c.drawImage(roleSprite(role), x - 6, tagY - 34);
            if (badge && viewer.health && !touch && !paused && (x - ax) ** 2 + (y - 8 - ay) ** 2 < 9 ** 2) {
              // The host already has a crown. Show the name just above it.
              hovered = {
                id: p.id,
                x,
                y: host ? tagY - 13 : tagY,
                color: badge.color,
                badge,
                role: host ? "" : role,
              };
            }
          }
          continue;
        }
        if (w.players.length === 1) this.arrow(x, y, marker);
        else {
          tags.push({ id: p.id, x, y, color: marker, badge, role: roleFor?.(p.id) });
          c.fillStyle = ink;
          c.fillRect(x - 8, y + 5, 16, p.armor ? 5 : 3);
          c.fillStyle = marker;
          c.fillRect(x - 7, y + 6, Math.round(p.health * 0.14), 1);
          if (p.armor) {
            c.fillStyle = "#70dcff";
            c.fillRect(x - 7, y + 8, Math.ceil((p.armor * 14) / MAX_ARMOR), 1);
          }
        }
      }
    }
    if (tags.length) this.drawTags(tags, labelFor);
    if (w.crates.length) drawCrates(c, w.crates, time, this.reduced, local, this.x, this.y, touch);
    for (const f of w.grenades) drawFlight(c, f, time, this.reduced);
    for (const r of w.rockets) drawRocket(c, r, Math.max(r.start, time));
    for (const jet of this.jets) {
      const tip = barrel(FLAMETHROWER, bearing(jet.x, jet.y), jet.x, jet.y, equipment[FLAMETHROWER].range);
      drawFlame(c, g, jet, tip, now, this.reduced);
    }
    this.streaks = this.streaks.filter((f) => f.end > now);
    for (const f of this.streaks) {
      const strength = f.mine || !dense ? 1 : crowded ? 0.35 : 0.55;
      const remaining = f.end - now;
      c.globalAlpha = (remaining / 84) * strength;
      if (f.gun === UZI) {
        drawUziTracer(c, f.x, f.y, f.tx, f.ty, this.reduced ? 0 : tracerMs - remaining);
        continue;
      }
      c.beginPath();
      c.moveTo(f.x, f.y);
      c.lineTo(f.tx, f.ty);
      const turret = f.gun === TURRET,
        sniper = f.gun === SNIPER,
        spread = f.gun === SHOTGUN;
      c.strokeStyle = turret ? "#27cce9" : sniper ? "#b777ff" : f.gun === MINIGUN ? "#ff5632" : "#ff932f";
      c.lineWidth = spread ? 2 : 3;
      c.stroke();
      c.lineWidth = 1;
      c.strokeStyle = turret ? "#eaffff" : sniper ? "#fcf4ff" : "#fffab5";
      c.stroke();
      c.fillStyle = turret ? "#6ef2ff" : "#ffb337";
      c.fillRect(Math.round(f.x - 4), Math.round(f.y) - 2, 8, 4);
      c.fillStyle = "#fffdd9";
      c.fillRect(Math.round(f.x - 2), Math.round(f.y) - 4, 4, 8);
    }
    c.globalAlpha = 1;
    this.particles = this.particles.filter((f) => f.life > now);
    for (const f of this.particles) {
      f.x += (f.vx * dt) / 16;
      f.y += (f.vy * dt) / 16;
      f.vy += dt / 100;
      c.fillStyle = f.color;
      c.fillRect(Math.round(f.x), Math.round(f.y), f.size, f.size);
    }
    if (viewer.health && !watching && !paused && this.rescue.target)
      this.rescue.draw(c, now, center, this.rescue.target, this, (this.cropTop * U) / this.viewHeight);
    this.bites.draw(c, now, this.reduced, center);
    this.areaOverlay?.(c, "labels");
    this.labels = this.labels.filter((a) => now - a.start < 700);
    for (const a of this.labels) this.text(a.msg, a.x, a.y - 15 - Math.round((now - a.start) / 30), a.color);
    if (dense && watching) {
      this.drawTags(
        [
          {
            id: watching.id,
            x: Math.round(center.x),
            y: Math.round(center.y) - headroom,
            color: "#ffda59",
            badge: badges[pathFor(watching.id)],
            role: roleFor?.(watching.id),
          },
        ],
        labelFor,
        true,
      );
    } else if (dense && viewer.health) {
      if (hovered) this.drawTags([hovered], labelFor, true);
      const x = Math.round(center.x),
        y = Math.round(center.y) - (art ? 8 : 0);
      c.fillStyle = ink;
      c.fillRect(x - 10, y - 35, 21, 11);
      c.fillRect(x - 4, y - 24, 9, 2);
      c.fillRect(x - 2, y - 22, 5, 2);
      c.fillStyle = "#ffda59";
      c.fillRect(x - 9, y - 34, 19, 9);
      c.fillRect(x - 3, y - 25, 7, 2);
      c.fillRect(x - 1, y - 23, 3, 2);
      c.font = "12px Jersey";
      c.textAlign = "center";
      c.fillStyle = ink;
      c.fillText("YOU", x, y - 26, 17);
    }
    const previewColor = building && plan ? this.drawPlan(plan, salvage, preview.drawing) : undefined;
    // Keep the landing reticle and drum visible on top of a packed crowd.
    if (target && lob === LAUNCHER) {
      drawArc(c, center.x, center.y, target.x, target.y, local.drum);
    } else if (aiming && !isLob(input.slot) && !(input.slot === FLAMETHROWER && this.aim.get(own) instanceof FlameJet)) {
      // The tracer starts at the character's hands, eight pixels above their feet.
      const length = Math.hypot(input.ax, input.ay) || 1;
      const dx = input.ax / length,
        dy = input.ay / length;
      const end = input.slot === BAZOOKA ? Math.max(46, Math.min(84, Math.floor(U / 2) - 60)) : 46;
      for (let distance = end; distance >= 20; distance -= 10) {
        const x = Math.round(center.x + dx * distance),
          y = Math.round(center.y - 8 + dy * distance);
        const size = distance === end ? 4 : 1;
        c.fillStyle = ink;
        c.fillRect(x - size - 1, y - 1, size * 2 + 3, 3);
        c.fillRect(x - 1, y - size - 1, 3, size * 2 + 3);
        c.fillStyle = "#ffda65";
        c.fillRect(x - size, y, size * 2 + 1, 1);
        c.fillRect(x, y - size, 1, size * 2 + 1);
      }
    } else if (!touch && !preview.picking && !preview.controller && !paused && viewer.health && !building) {
      c.fillStyle = ink;
      c.fillRect(ax - 6, ay - 1, 13, 3);
      c.fillRect(ax - 1, ay - 6, 3, 13);
      c.fillStyle = "#fffbd8";
      c.fillRect(ax - 5, ay, 4, 1);
      c.fillRect(ax + 2, ay, 4, 1);
      c.fillRect(ax, ay - 5, 1, 4);
      c.fillRect(ax, ay + 2, 1, 4);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    // Only a finger on the map obscures the tile. Leave the stick preview clear.
    this.magnify(touch && preview.magnify ? plan : undefined, previewColor, sx);
    if (this.flash > now && !this.reduced) {
      const red = c.createRadialGradient(V / 2, U / 2, U * 0.24, V / 2, U / 2, Math.max(V, U) * 0.58);
      red.addColorStop(0, "#e3281600");
      red.addColorStop(1, "#fe3316");
      c.globalAlpha = Math.min(0.55, (this.flash - now) / 400);
      c.fillStyle = red;
      c.fillRect(0, 0, V, U);
      c.globalAlpha = 1;
    }
  }
  private arrow(x: number, y: number, color: string, below = false) {
    const c = this.ctx;
    // Point at the hat from above, or at the health bar from below.
    const tip = below ? y + 9 : y - (art ? 28 : 22);
    const d = below ? -1 : 1;
    c.fillStyle = ink;
    c.fillRect(x - 4, tip - 6 * d, 9, 4 * d);
    c.fillRect(x - 2, tip - 2 * d, 5, 2 * d);
    c.fillStyle = color;
    c.fillRect(x - 3, tip - 5 * d, 7, 2 * d);
    c.fillRect(x - 1, tip - 3 * d, 3, 2 * d);
    c.fillRect(x, tip - d, 1, d);
  }
  private drawTags(tags: PlayerTag[], labelFor: (id: number) => string, dense = false) {
    // At most 12 players get labels. Reserve crowns first, independently of
    // the order the bodies are painted in as two players pass each other.
    tags.sort((a, b) => Number(!!b.role) - Number(!!a.role) || a.id - b.id);
    const c = this.ctx;
    c.font = "12px Jersey";
    const placed: {
      left: number;
      right: number;
      baseline: number;
      textX: number;
      label: string;
      tag: PlayerTag;
    }[] = [];
    for (const tag of tags) {
      const label = labelFor(tag.id);
      const offset = (tag.badge ? 7 : 0) + (tag.role ? 6 : 0);
      const half = Math.ceil(Math.min(64, c.measureText(label).width) / 2) + 2 + offset;
      const target = tag.x + tagShift(tag, tags, half);
      // At spawn, a name can hide another survivor's face. Use the
      // space below the health bar if that side is clear.
      const coversPlayer = (y: number) =>
        tags.some((p) => p !== tag && Math.abs(p.x - target) < half + 9 && p.y >= y && p.y < y + 26);
      const above = tag.y - (dense ? 25 : art ? 38 : 32);
      const below = tag.y + 28;
      const under = !dense && coversPlayer(above) && !coversPlayer(below);
      let x = target,
        baseline = under ? below : above;
      // Nudge a name up to ten pixels to fit a gap. A larger adjustment
      // could put it back over the head that tagShift moved it away from.
      for (let row = 0; row <= 2; row++) {
        const near = placed.filter((p) => Math.abs(p.baseline - baseline) < 14);
        const fits = (x: number) => near.every((p) => x + half <= p.left || x - half >= p.right);
        if (fits(target)) break;
        let best = Infinity;
        for (const p of near) {
          for (const edge of [p.left - half, p.right + half]) {
            const distance = Math.abs(edge - target);
            if (distance > 10 || distance >= best) continue;
            if (Math.abs(edge - tag.x) <= half + 10 && fits(edge)) {
              x = edge;
              best = distance;
            }
          }
        }
        if (best < Infinity || row === 2) break;
        baseline += under ? 14 : -14;
      }
      const left = x - half,
        right = x + half;
      placed.push({ left, right, baseline, textX: x + offset, label, tag });
      if (!dense) {
        const inset = Math.min(5, half);
        this.arrow(Math.max(left + inset, Math.min(right - inset, tag.x)), tag.y, tag.color, under);
      }
    }
    // Draw the names together so a later arrow can't paint over a crown.
    for (const { label, tag, left, textX, baseline } of placed.reverse()) {
      if (tag.badge) c.drawImage(markers.get(tag.badge)!, left + 1, baseline - 10);
      if (tag.role) c.drawImage(roleSprite(tag.role), left + (tag.badge ? 14 : 0), baseline - 10);
      this.text(label, textX, baseline, tag.color, 64);
    }
  }
  text(label: string, x: number, y: number, color: string, maxWidth?: number) {
    const c = this.ctx;
    c.font = "12px Jersey";
    c.textAlign = "center";
    c.lineWidth = 2;
    c.strokeStyle = ink;
    c.strokeText(label, x, y, maxWidth);
    c.lineWidth = 1;
    c.fillStyle = color;
    c.fillText(label, x, y, maxWidth);
  }
}
