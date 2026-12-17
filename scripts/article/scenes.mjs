// Three staged frames of one camp. These explain the rules and never
// stand in for the measured maps or telemetry.
import { Game, S, W, H, CX, CY, COLS, BARRICADE, PULSE, idle, coord, variants } from "../../src/game.ts";
import { artReady } from "../../src/actor-sheet.ts";
import { Arena, pose } from "../../src/render.ts";
import { PAD, surface } from "../../src/scenery.ts";
import { drawCrates } from "../../src/loot.ts";

export async function scenes(sky) {
  await artReady;
  const images = {};
  // Embed a lighter copy of the title screen artwork for the article header.
  const bg = surface(1120, 630);
  bg.imageSmoothingEnabled = true;
  bg.imageSmoothingQuality = "high";
  bg.drawImage(sky, 0, 0, bg.canvas.width, bg.canvas.height);
  images["dusk.webp"] = bg.canvas.toDataURL("image/webp", 0.82);
  const arena = new Arena(document.createElement("canvas"));
  const floor = surface(W / 2, H / 2);
  floor.drawImage(arena.ground, PAD, PAD, W, H, 0, 0, W / 2, H / 2);
  images["ground.webp"] = floor.canvas.toDataURL("image/webp", 0.9);
  for (const [i, z] of variants.entries())
    images[z.name.toLowerCase() + ".png"] = pose(i, 1, 1, false).toDataURL();
  images["fighter.png"] = pose(-1, 1, 1, false).toDataURL();
  const box = surface(24, 30);
  drawCrates(box, [{ x: 12, y: 25, end: 300 }], 0, true, { x: 12, y: 25 }, 0, 0, false);
  images["loot.png"] = box.canvas.toDataURL();

  for (const scene of ["build", "siege", "revive"]) {
    const game = new Game([1, 2, 3], 781);
    const w = game.w;
    arena.reset();
    arena.canvas.width = 396;
    arena.canvas.height = 198;
    arena.ctx.imageSmoothingEnabled = false;
    const build = scene === "build",
      revive = scene === "revive";
    const place = (p, dx, dy) => Object.assign(p, { x: coord(CX + dx), y: coord(CY + dy), inv: 0, walk: 0 });
    const [you, left, right] = w.players;
    place(you, 0, 0);
    place(left, -4, 1);
    place(right, 4, -1);
    left.face = -1;
    right.face = 1;
    right.gun = right.slot = PULSE;
    if (revive) {
      you.health = 0;
      you.revive = 32;
      place(left, -1, 0);
    }
    // The opening budget buys twelve blocks. Preview the twelfth on the east side.
    for (let x = -5; x <= 0; x++) game.place(CX + x, CY + 4);
    for (let y = -2; y <= 3; y++) if (y || !build) game.place(CX + 6, CY + y);
    if (!build) {
      Object.assign(w, { tick: 780, wave: 1, intermission: 0 });
      let seed = 68;
      const rand = (n) => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
      const taken = new Set();
      for (let i = 0; i < 100; i++) {
        const dx = rand(33) - 16,
          dy = Math.floor(rand(197) / 11) - 8;
        if ((Math.abs(dx) < 7 && Math.abs(dy) < 6) || taken.has(dx + dy * COLS)) continue;
        if ((dx < -10 && dy < -4) || (dx > 10 && dy < -4)) continue;
        taken.add(dx + dy * COLS);
        const x = CX + dx,
          y = CY + dy;
        w.zombies.push({
          id: w.nextId++,
          x,
          y,
          kind: 0,
          hp: 1,
          from: x + y * COLS,
          hit: 0,
          moved: 775 - rand(22),
          delay: 9,
        });
      }
      w.crates = [{ x: coord(CX + 9), y: coord(CY + 2), end: w.tick + 260 }];
      arena.bursts.push({ x: coord(CX - 10), y: coord(CY - 1), start: 855, radius: 5 * S });
      arena.streaks.push({
        x: right.x,
        y: right.y - 7,
        tx: coord(CX + 13),
        ty: coord(CY - 3),
        gun: PULSE,
        mine: false,
        end: 1050,
      });
    }
    const input = { ...idle(), ax: 1, ay: 0, slot: build ? BARRICADE : PULSE };
    arena.draw(
      game,
      1,
      input,
      {
        touch: false,
        targeting: false,
        salvage: false,
        plan: build ? { x: CX + 6, y: CY, kind: BARRICADE } : undefined,
        watching: revive ? left : undefined,
      },
      1000,
      0,
      false,
      () => "lan",
      (id) => ["", "You", "P2", "P3"][id],
    );
    images[scene + ".png"] = arena.canvas.toDataURL();
  }
  return images;
}
