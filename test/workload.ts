import { COLS, CY, Game, ROWS, coord, terrain, type Command } from "../src/game.ts";

export type Layout = "crowd" | "split" | "bridge";

// Shared by rendered pages and the extra, unrendered browser clients. An
// acknowledgement can cover several submitted samples. Count the skipped
// ones separately from inputs still in flight at the end of the run.
export function trackInputs() {
  const sent = new Map<number, { order: number; time: number }>();
  const times: number[] = [];
  let samples = 0,
    through = 0;
  return {
    reset() {
      sent.clear();
      samples = through = times.length = 0;
    },
    submit(id: number | undefined, time: number) {
      if (id === undefined) return;
      sent.delete((id - 256) & 65535);
      sent.set(id, { order: ++samples, time });
    },
    acknowledge(id: number | undefined, time: number) {
      if (id === undefined) return;
      const sample = sent.get(id);
      if (!sample || sample.order <= through) return;
      through = sample.order;
      times.push(time - sample.time);
      sent.delete(id);
    },
    read() {
      const sorted = times.slice().sort((a, b) => a - b);
      const percentile = (fraction: number) =>
        Math.round((sorted[Math.ceil(sorted.length * fraction) - 1] ?? 0) * 100) / 100;
      return {
        samples,
        acks: times.length,
        pending: samples - through,
        combined: through - times.length,
        ackP50: percentile(0.5),
        ackP95: percentile(0.95),
        ackP99: percentile(0.99),
      };
    },
  };
}

// Self-contained so the exact same driver runs in Playwright, grouped
// browser simulations, native clients and deterministic replay.
export function driveCommand(t: number, id: number, layout: Layout): Command {
  const angle = (t + id * 43) * 0.041;
  const d = (Math.floor((t + id * 13) / 23) + id) % 4;
  const side = id % 2 ? -1 : 1;
  const advance = layout === "bridge" && t < 94;
  return {
    slot: 1,
    dx: advance ? side : [1, 0, -1, 0][d],
    dy: advance ? 0 : [0, 1, 0, -1][d],
    ax: Math.round(220 * (layout === "crowd" ? Math.cos(angle) : side * Math.abs(Math.cos(angle)))),
    ay: Math.round(220 * Math.sin(angle)),
    fire: 1,
    action: 0,
    vertical: false,
  };
}

// A match with a repeatable seed, player order and starting positions.
// The bridge layout deliberately leaves players around the central walls.
// Split starts two distant camps on open tiles, away from that bottleneck.
export function startingWorld(players: number, seed: number, layout: Layout) {
  const g = new Game(
    Array.from({ length: players }, (_, i) => i + 1),
    seed,
  );
  if (layout !== "split") return g.w;
  for (const side of [-1, 1]) {
    const center = COLS / 2 + side * 24;
    const free: { x: number; y: number; distance: number }[] = [];
    for (let y = 2; y < ROWS - 2; y++) {
      for (let x = 2; x < COLS - 2; x++) {
        const pos = x + COLS * y;
        if ((x - COLS / 2) * side < 12 || terrain[pos] || g.barriers[pos]) continue;
        free.push({ x, y, distance: (x - center) ** 2 + (y - CY) ** 2 });
      }
    }
    free.sort((a, b) => a.distance - b.distance);
    let at = 0;
    for (const p of g.w.players) {
      if ((p.id % 2 ? -1 : 1) !== side) continue;
      const tile = free[at++];
      p.x = coord(tile.x);
      p.y = coord(tile.y);
    }
  }
  return g.w;
}
