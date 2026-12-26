import { actors, drawActor } from "./actor-sheet.ts";
import { icon } from "./art.ts";
import { select } from "./audio.ts";
import { drawCrash, drawStars } from "./charge-effects.ts";
import { charge } from "./charge.ts";
import { defenses } from "./defenses.ts";
import { CX, CY, equipment, UZI, S } from "./game.ts";
import { drawHeld, drawUziTracer } from "./held.ts";
import { pose } from "./render.ts";
import { PAD, surface } from "./scenery.ts";

type Canvas = CanvasRenderingContext2D;
export const boss = { wave: 15, hp: 120, warning: 2, feeding: 4, stun: 6 } as const;
const warning = boss.warning * 1000,
  arrival = 1600,
  emerge = arrival + warning;
const radius = 2 * S;
const ink = "#180f23",
  hot = "#ff5935",
  gold = "#ffcb4b";

// Keep the exact four-by-four target visible under walls and actors. The
// yellow marks close in on the corners over the two-second warning.
function cracks(c: Canvas, progress: number) {
  c.save();
  c.fillStyle = "#ff361c54";
  c.fillRect(-radius, -radius, 2 * radius, 2 * radius);
  for (let side = 0; side < 4; side++) {
    c.rotate(Math.PI / 2);
    c.fillStyle = ink;
    c.fillRect(-radius, -radius - 1, 2 * radius, 4);
    c.fillStyle = hot;
    c.fillRect(-radius, -radius, 2 * radius, 2);
    c.fillStyle = gold;
    const length = Math.round(progress * radius);
    c.fillRect(-length, -radius, length * 2, 2);
    c.fillRect(-radius, -radius, 5, 3);
    c.fillRect(-radius, -radius, 3, 5);
    for (let i = 0; i < 6; i++) c.fillRect(i - 3, -radius - 4 - Math.abs(i - 3), 1, 3);
    for (let i = 1; i < radius * 1.3 * progress; i++) {
      const x = Math.round(i * 0.6 + Math.sin(i * 0.8 + side) * 2);
      c.fillStyle = ink;
      c.fillRect(x - 1, i, 5, 2);
      c.fillStyle = i % 4 ? hot : gold;
      c.fillRect(x, i, 2, 1);
    }
  }
  c.restore();
}

function actor(c: Canvas, kind: number, x: number, y: number, step: number) {
  c.fillStyle = "#141125aa";
  c.fillRect(x - 7, y - 2, 14, 4);
  if (actors) drawActor(c, actors, kind, step, kind === -1 ? 0 : x > 0 ? 7 : 1, false, x, y);
  else {
    const image = pose(kind, x > 0 ? -1 : 1, step === 2 ? -1 : step, false);
    c.drawImage(image, x - (image.width >> 1), y - image.height + 2);
  }
}

function block(c: Canvas, name: "blastwall" | "barricade", x: number, y: number) {
  c.save();
  c.translate(x, y);
  for (const [fill, path] of defenses[name]) {
    c.fillStyle = fill;
    c.fill(new Path2D(path));
  }
  c.restore();
}

function crater() {
  const c = surface(88, 64);
  c.translate(44, 32);
  for (let i = 0; i < 38; i++) {
    const x = Math.round(Math.cos(i * 2.4) * (31 + (i % 8)));
    const y = Math.round(Math.sin(i * 2.4) * (19 + (i % 5)));
    c.fillStyle = ink;
    c.fillRect(x, y, 4, 3);
    c.fillStyle = i % 4 ? "#7a6970" : "#fc9743";
    c.fillRect(x, y - 1, 3, 2);
  }
  for (let y = -19; y < 20; y++) {
    const x = Math.round(32 * Math.sqrt(1 - (y / 20) ** 2)) + ((y * y) % 4);
    c.fillStyle = "#191428";
    c.fillRect(-x - 2, y, x * 2 + 5, 2);
    c.fillStyle = "#573043";
    c.fillRect(-x, y, x * 2, 1);
    c.fillStyle = y < -12 ? "#362034" : "#100e1e";
    c.fillRect(5 - x, y, 2 * x - 9, 1);
  }
  for (let i = 0; i < 50; i++) {
    const a = i * 2.4;
    c.fillStyle = i % 6 ? "#302036" : hot;
    c.fillRect(Math.round(26 * Math.cos(a)), Math.round(14 * Math.sin(a)), 2 + (i % 6), 1 + (i % 2));
  }
  return c.canvas;
}

const horde = [
  [-140, -3, 1],
  [-159, 21, 0],
  [-131, 56, 0],
  [-122, -37, 2],
  [-89, -77, 0],
  [-68, 87, 4],
  [89, -43, 3],
  [68, -28, 0],
  [103, 26, 1],
  [115, 3, 0],
  [89, 49, 0],
  [137, -34, 2],
  [127, 43, 4],
  [58, 65, 0],
  [157, -6, 0],
  [151, 14, 3],
  [50, -53, 1],
];

// A local illustration of a single attack. Never start a Game or modify the
// arena. The still background comes from the same crossing as a real run.
export function devourPreview(
  root: HTMLElement,
  ground: HTMLCanvasElement,
  frames: HTMLCanvasElement[],
  reduced: boolean,
) {
  root.innerHTML = `<div class="devour-stage">
    <div class="devour-health">${icon("skull")} Leviathan <span></span><div><b></b></div></div>
    <div class="devour-callout"></div>
  </div>
  <div class="devour-status">
    <div role="status"><strong></strong><span></span></div><output aria-live="off"></output>
    <i></i>
  </div>
  <div class="devour-actions">
    <button class="button slate"></button>
    <button class="button slate">${icon("restart")} Replay</button>
    <button class="button gold"></button>
  </div>`;
  const stage = root.querySelector(".devour-stage")!;
  const bar = root.querySelector<HTMLElement>(".devour-health b")!;
  const health = root.querySelector(".devour-health span")!;
  const callout = root.querySelector<HTMLElement>(".devour-callout")!;
  const title = root.querySelector("strong")!;
  const hint = root.querySelector('[role="status"] span')!;
  const timer = root.querySelector("output")!;
  const progress = root.querySelector("i")!;
  const [pause, replay, wall] = root.querySelectorAll("button");
  const c = surface(864, 216);
  stage.prepend(c.canvas);
  const center = c.canvas.width / 2;
  c.translate(center, 120);
  const scene = surface(c.canvas.width, c.canvas.height);
  scene.translate(center, 120);
  scene.drawImage(ground, -CX * S - PAD, -CY * S - PAD);
  const hole = crater();
  for (let y = -5; y < 5; y++) {
    if (y < -2 || y > 1) block(scene, "barricade", 0, y * S);
    block(scene, "barricade", -9 * S, y * S);
  }
  for (let x = -8; x <= 0; x++) {
    block(scene, "barricade", x * S, -6 * S);
    block(scene, "barricade", x * S, 5 * S);
  }

  let blast = false,
    paused = false,
    elapsed = 0,
    last = 0,
    frame = 0;
  function status(name: string, text: string, left: number, total: number, label = "", color = gold) {
    if (title.textContent !== name) {
      title.textContent = name;
      callout.textContent = label;
      root.dataset.phase = name;
      root.style.setProperty("--phase", color);
    }
    if (hint.textContent !== text) hint.textContent = text;
    const value = left ? (Math.ceil(left / 100) / 10).toFixed(1) + "s" : "";
    if (timer.value !== value) timer.value = value;
    progress.style.width = (left / total) * 100 + "%";
  }

  function paint() {
    const age = elapsed - emerge;
    const duration = (blast ? boss.stun : boss.feeding) * 1000;
    const falling = age - duration;
    const shots = Math.min(duration / 500, Math.max(0, Math.floor(age / 500)));
    const hp = boss.hp - shots * equipment[UZI].damage * 2;
    const step = reduced || elapsed >= emerge ? 0 : 1 + (Math.floor(elapsed / 220) % 2);
    const t = Math.max(0, Math.min(1, (elapsed - arrival) / warning));
    const x = -12 - Math.round(54 * (reduced ? Number(t > 0) : Math.min(1, t * 1.7)));
    const shotAge = age % 500;
    const shot = shots > 0 && falling < 0 && shotAge < 130 && !reduced;
    c.drawImage(scene.canvas, -center, -120);
    for (const [px, py, kind] of horde) actor(c, kind, px, py, step && (px % 2 ? step : 3 - step));
    if (age < 0) {
      for (let y = -2; y < 2; y++) block(c, "barricade", 0, y * S);
      actor(c, 0, 17, -8, step);
      actor(c, 1, 19, 13, step);
      if (elapsed >= arrival) cracks(c, t);
      if (blast) block(c, "blastwall", -S, S);
    } else {
      c.drawImage(hole, -44, -32);
      if (!reduced && age < 430) drawCrash(c, 0, 0, age, false);
      const depth = reduced ? Number(falling >= 0) : Math.max(0, 1 - age / 220, falling / 430);
      if (depth < 1) {
        c.save();
        c.beginPath();
        c.rect(-54, -66, 108, 91);
        c.clip();
        c.drawImage(
          frames[reduced ? 0 : Math.floor(age / 140) % frames.length],
          -50,
          -58 + Math.round(85 * depth),
        );
        c.restore();
      }
      if (falling < 0 && (age > 220 || reduced)) {
        if (blast) drawStars(c, 0, -21, reduced ? 0 : age / 35, (-falling / duration) * charge.recovery);
        // Keep the red throat visible between the four gold corners.
        for (const dx of [-1, 1])
          for (const dy of [-1, 1]) {
            c.fillStyle = shot ? "#fffac6" : gold;
            c.fillRect(dx * 11, dy * 10, -dx * 5, -dy * 2);
            c.fillRect(dx * 11, dy * 10, -dx * 2, -dy * 5);
          }
      }
    }
    actor(c, -1, x, 8, t > 0 && t < 0.59 ? step : 0);
    drawHeld(c, UZI, x, 8, 1, 0, 0, shot ? 140 - shotAge : 0);
    if (shot) drawUziTracer(c, x + 16, 0, -3, 0, shotAge);
    c.fillStyle = gold;
    for (let j = 0; j < 5; j++) c.fillRect(x - 4 + j, -25 + j, 9 - 2 * j, 1);

    if (health.textContent !== hp + " / " + boss.hp) {
      health.textContent = hp + " / " + boss.hp;
      bar.style.width = (hp / boss.hp) * 100 + "%";
    }
    if (elapsed < arrival)
      status(
        "Wave " + boss.wave,
        blast ? "Blast wall set. Watch the ground." : "Watch the ground. Prepare blast walls.",
        arrival - elapsed,
        arrival,
        "Leviathan is coming",
      );
    else if (age < 0)
      status(
        "Devour",
        blast ? "Blast wall set. Get clear!" : "Move off the cracked tiles!",
        -age,
        warning,
        "",
        "#ff8668",
      );
    else if (falling < 0)
      status(
        blast ? "Stunned" : "Feeding",
        "Shoot the glowing throat for 2× damage.",
        -falling,
        duration,
        blast ? "" : "2×",
        "#80e6d3",
      );
    else if (falling < 800) status("Dive", "Leviathan burrows back underground.", 800 - falling, 800);
    else {
      status("Preview complete", boss.hp - hp + " damage in " + duration / 1000 + " seconds.", 0, 1);
      if (document.activeElement === pause) replay.focus({ preventScroll: true });
      pause.disabled = true;
    }
  }
  function controls() {
    pause.innerHTML = paused ? icon("play") + "Resume" : icon("pause") + "Pause";
    wall.innerHTML = icon("blastwall") + (blast ? "Remove wall" : "Try blast wall");
  }
  function reset() {
    paused = false;
    elapsed = 0;
    pause.disabled = false;
    controls();
    paint();
    play();
  }
  pause.onclick = () => {
    select();
    paused = !paused;
    controls();
    if (paused) cancelAnimationFrame(frame);
    else play();
  };
  replay.onclick = () => {
    select();
    reset();
  };
  wall.onclick = () => {
    select();
    blast = !blast;
    if (elapsed >= emerge) reset();
    else {
      controls();
      paint();
    }
  };
  function play() {
    cancelAnimationFrame(frame);
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    if (!stage.isConnected) return;
    if (now - last >= 1000 / 30) {
      elapsed += now - last;
      last = now;
      paint();
    }
    if (!pause.disabled) frame = requestAnimationFrame(tick);
  }
  reset();
  pause.focus({ preventScroll: true });
}
