import { surface } from "../../src/scenery.ts";
import { angles, cells, height, poses, renderer, width } from "./colossus.mjs";
import { chargeFrame, frames, scene, scenes } from "./scene.mjs";

export const modes = ["Current", "PNG", "Live"];
const warmup = 18;
const nextFrame = () => new Promise(requestAnimationFrame);

export async function sprites(arena) {
  const img = new Image();
  const start = performance.now();
  img.src = __ATLAS__;
  await img.decode();
  const cache = Array.from({ length: poses.length * 2 }, () => []);
  for (const [i, [angle, pose, hit]] of cells.entries()) {
    const c = surface(width, height);
    c.drawImage(
      img,
      (i % angles) * width,
      Math.floor(i / angles) * height,
      width,
      height,
      0,
      0,
      width,
      height,
    );
    cache[pose * 2 + Number(hit)][angle] = c.canvas;
  }
  const decodeMs = performance.now() - start;
  const render = renderer();
  // WebKit can defer reading a source canvas until after the next boss
  // has been painted. Give every giant its own reusable drawing surface.
  const live = new Map();
  const buffer = new ImageData(render(0, 0, false), width, height);
  function paint(angle, pose, hit, id) {
    if (!live.has(id)) live.set(id, surface(width, height));
    const c = live.get(id);
    render(angle, pose, hit);
    c.putImageData(buffer, 0, 0);
    return c.canvas;
  }
  function png(angle, pose, hit) {
    return cache[pose * 2 + Number(hit)][angle];
  }

  // Verify the actual decoded frames, including hit flashes, before measuring.
  // Read only a scratch canvas. Timed draws never force a GPU readback.
  const check = surface(width, height);
  for (const [i, cell] of cells.entries()) {
    check.clearRect(0, 0, width, height);
    check.drawImage(png(...cell), 0, 0);
    const bytes = check.getImageData(0, 0, width, height).data;
    const raw = render(...cell);
    if (raw.some((byte, j) => byte !== bytes[j]))
      throw Error("PNG differs from the live model at frame " + i);
  }

  let draws = 0;
  function select(mode) {
    const sprite = mode === "PNG" ? png : paint;
    draws = 0;
    arena.chargeSprite =
      mode === "Current"
        ? undefined
        : (z, target) => {
            draws++;
            const [angle, pose] = chargeFrame(z, target, arena.reduced);
            return sprite(angle, pose, z.hit > 0, z.id);
          };
  }
  return { png, select, decodeMs, count: () => draws, checked: cells.length };
}

const percentile = (values, n) => [...values].sort((a, b) => a - b)[Math.ceil((values.length * n) / 100) - 1];
function summary(samples) {
  const cost = samples.flatMap((s) => s.cost),
    gap = samples.flatMap((s) => s.gap);
  return {
    median: percentile(cost, 50),
    p95: percentile(cost, 95),
    gap95: percentile(gap, 95),
    late: gap.filter((t) => t > 25).length,
    frames: cost.length,
  };
}

async function trial(arena, art, fixture, mode, check) {
  art.select(mode);
  arena.reset();
  for (let i = 0; i < warmup; i++) {
    await nextFrame();
    check();
    fixture.draw(i, fixture.prepare(i));
  }
  arena.reset();
  const before = art.count();
  const cost = [],
    gap = [];
  let previous = await nextFrame();
  for (let i = 0; i < frames; i++) {
    check();
    const now = fixture.prepare(i);
    const start = performance.now();
    fixture.draw(i, now);
    cost.push(performance.now() - start);
    const next = await nextFrame();
    gap.push(next - previous);
    previous = next;
  }
  check();
  return { mode, cost, gap, drawn: art.count() - before };
}

export async function measure(arena, art, progress, check, full) {
  const rounds = full ? 6 : 3;
  const results = [];
  let done = 0;
  for (const spec of scenes) {
    const fixture = scene(arena, spec);
    const trials = [];
    // Rotate the starting mode and reverse the order for the longer test.
    // This covers all six permutations with identical snapshots per pass.
    for (let round = 0; round < rounds; round++) {
      const order = round < 3 ? modes : [...modes].reverse();
      for (let i = 0; i < modes.length; i++) {
        const mode = order[(round + i) % order.length];
        progress(spec, mode, done++, rounds * modes.length * scenes.length);
        trials.push(await trial(arena, art, fixture, mode, check));
      }
    }
    const counts = trials.filter((t) => t.mode !== "Current").map((t) => t.drawn);
    if (!counts[0] || new Set(counts).size !== 1) throw Error("Mismatched visible Colossus counts");
    const rows = modes.map((mode) => ({ mode, ...summary(trials.filter((t) => t.mode === mode)) }));
    results.push({ ...spec, drawnPerFrame: counts[0] / frames, rows, trials });
  }
  return {
    viewport: [innerWidth, innerHeight],
    canvas: [arena.canvas.width, arena.canvas.height],
    decodedFrames: art.checked,
    decodeMs: art.decodeMs,
    reduced: arena.reduced,
    userAgent: navigator.userAgent,
    rounds,
    warmup,
    results,
  };
}
