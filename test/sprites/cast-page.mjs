import { Arena as Before } from "./src/baseline-render.ts";
import { Arena as After } from "./src/render.ts";
import { actors, artReady } from "./src/actor-sheet.ts";
import { directions, frameId, survivorRows } from "./src/sprite-layout.ts";
import { COLOSSUS } from "./src/infected.ts";
import { checksum } from "./src/game.ts";
import { openingPack } from "./src/wave-budget.ts";
import { scene, scenes, frames } from "./test/sprites/scene.mjs";
const request = () => new Promise(requestAnimationFrame);
const ensure = (value, msg) => {
  if (!value) throw Error(msg);
};
const specs = [
  { title: "Opening", players: 2, zombies: openingPack(1, 2), giants: 0, wave: 1 },
  ...scenes,
].map((s) => ({ ...s, mixed: true }));
const canvas = document.querySelector("canvas");
const arenas = [new Before(canvas), new After(canvas)];
window.check = async (only) => {
  await document.fonts.load("12px Jersey");
  ensure((await artReady) && actors, "sheet failed to decode");
  const checked = [];
  const c = arenas[0].ctx;
  ensure(c === arenas[1].ctx, "canvas mismatch");
  const draw = c.drawImage;
  let old, regular, boss, people;
  const headings = new Set(),
    variants = new Set();
  const byOrigin = new Map(__FRAMES__.coords.map(([x, y], id) => [x + y * __FRAMES__.width, id]));
  ensure(byOrigin.size === 1936, "invalid frame count");
  c.drawImage = function (...args) {
    if (args[0] === actors) {
      const [, u, v, w, h, , , dw, dh] = args;
      const id = byOrigin.get(u + v * __FRAMES__.width);
      const coords = __FRAMES__.coords[id];
      ensure(coords && w === dw && h === dh && w === coords[2] && h === coords[3], "invalid crop");
      if (id < frameId(COLOSSUS, 0, 0, false)) {
        ++regular;
        const slot = id >> 1;
        if (id < frameId(0, 0, 0, false)) {
          people++;
          headings.add(slot % directions);
        } else variants.add(Math.floor((Math.floor(slot / directions) - survivorRows) / 5));
      } else ++boss;
    } else if (
      args.length === 3 &&
      ((args[0].width === 21 && args[0].height === 24) || (args[0].width === 42 && args[0].height === 48))
    )
      old++;
    return draw.apply(this, args);
  };
  try {
    for (const s of only === undefined ? specs : [specs[only]]) {
      const sims = arenas.map((a) => {
        a.reset();
        return scene(a, s);
      });
      let maxDrawn = 0;
      for (let f = 0; f < frames; f++) {
        old = regular = boss = people = 0;
        let snapshot;
        for (const sim of sims) {
          const time = sim.prepare(f);
          const state = checksum(sim.w);
          ensure(snapshot === undefined || snapshot === state, "different snapshots at " + f);
          snapshot = state;
          sim.draw(f, time);
          ensure(state === checksum(sim.w), "drawing changed simulation at " + f);
        }
        // The new silhouettes need up to six extra pixels of margin near the
        // bottom of the camera. Never accept a faster result from fewer actors.
        ensure(
          regular + boss >= old && people === s.players && boss === s.giants,
          JSON.stringify({ name: s.title, f, regular, people, boss, old }),
        );
        maxDrawn = Math.max(maxDrawn, regular + boss);
      }
      checked.push({ title: s.title, maxDrawn });
    }
  } finally {
    delete c.drawImage;
  }
  ensure(c.drawImage === draw, "drawImage was not restored");
  ensure(headings.size === 16 && variants.size === 7, "incomplete direction or mob coverage");
  return {
    checked,
    isolated: crossOriginIsolated,
    viewport: [innerWidth, innerHeight],
    canvas: [canvas.width, canvas.height],
    dpr: devicePixelRatio,
    touch: matchMedia("(pointer:coarse)").matches,
    frames,
    specs,
  };
};
window.run = async ({ spec, reps, style, reverse }) => {
  const s = specs[spec],
    sims = arenas.map((a) => {
      a.reset();
      return scene(a, s);
    });
  const record = [];
  for (let k = 0; k < 24; k++) {
    const f = (k * 7) % frames;
    for (const i of [0, 1]) {
      await request();
      sims[i].draw(f, sims[i].prepare(f));
    }
  }
  ensure(document.visibilityState === "visible", "page not visible");
  const order = [];
  for (let r = 0; r < reps; r++) {
    if (style === "pairs") {
      for (let f = 0; f < frames; f++)
        for (let j = 0; j < 2; j++) order.push([r, f, (r + f + j + reverse) % 2]);
    } else {
      for (let j = 0; j < 2; j++) for (let f = 0; f < frames; f++) order.push([r, f, (r + j + reverse) % 2]);
    }
  }
  let prev = await request(),
    wall = performance.now();
  for (const [round, f, index] of order) {
    const sim = sims[index],
      time = sim.prepare(f);
    const a = performance.now();
    sim.draw(f, time);
    const cost = performance.now() - a;
    const stamp = await request(),
      end = performance.now();
    record.push({ round, f, index, cost, gap: stamp - prev, wall: end - wall });
    prev = stamp;
    wall = end;
  }
  ensure(document.visibilityState === "visible", "page lost visibility");
  return { scene: s.title, record };
};

if (__INTERACTIVE__) {
  window.showSample = async (version) => {
    await document.fonts.load("12px Jersey");
    ensure(await artReady, "Could not load the character art");
    const a = arenas[version];
    a.resize();
    a.reset();
    const sim = scene(a, specs[2]);
    sim.draw(38, sim.prepare(38));
  };
}
