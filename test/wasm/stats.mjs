export const modes = ["ts", "paths", "horde"];

// Every six rounds exercise all permutations. Each version runs first,
// second and third equally often, including in every three-round block.
export const order = [
  [0, 1, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
  [1, 0, 2],
  [0, 2, 1],
];
export const median = (a) => {
  const x = a.slice().sort((a, b) => a - b);
  return (x[Math.floor((x.length - 1) / 2)] + x[Math.floor(x.length / 2)]) / 2;
};

export function summarizeRooms({ measurements, sizes }) {
  const summary = {};
  for (const n of sizes) {
    const result = (summary[n] = {});
    for (const mode of modes) {
      const samples = measurements.filter((s) => s.mode === mode && s.players === n);
      const med = (fn) => +median(samples.map((t) => fn(t.stats))).toFixed(2);
      result[mode] = {
        passed: samples.filter((t) => !t.failures.length).length,
        slowestArea: Math.min(...samples.map((t) => t.stats.tps[0])),
        medianPlayerMs: med((s) => s.ackP95[1]),
        p95PlayerMs: med((s) => s.ackP95[2]),
        slowestPlayerMs: med((s) => s.ackP95[3]),
        worstFrameMs: med((s) => s.frameP95[1]),
        cameraUpdates: med((s) => s.updates[1]),
      };
    }
  }
  return summary;
}

export function paired(reference, alternative) {
  const change = alternative.map((ms, i) => 100 * (1 - ms / reference[i]));
  return { savedPct: +median(change).toFixed(2) || 0, wins: change.filter((n) => n > 0).length };
}

export function simulationSummary(trials, names) {
  const summary = {};
  for (const name of names) {
    const times = (mode) => trials.map((t) => t[mode][name].median);
    const ms = Object.fromEntries(modes.map((m) => [m, median(times(m))]));
    summary[name] = {
      ms,
      paths: paired(times("ts"), times("paths")),
      horde: paired(times("ts"), times("horde")),
    };
  }
  return summary;
}
