export const HZ = 30;

// Every fighter brings the full opening wave. Beyond six players, the extra
// horde grows with the perimeter of a group sharing the same arena.
export function waveBudget(wave: number, players: number) {
  const extra = Math.floor((wave - 1) * 10 + Math.pow(wave - 1, 1.67) * 1.6);
  return 38 * players + Math.floor(extra * Math.min(players, Math.sqrt(6 * players)));
}

export const ACTIVE_LIMIT = 1400;
export const openingPack = (wave: number, players: number) =>
  Math.min(ACTIVE_LIMIT, (16 + Math.min(68, wave * 4)) * players);
export function wavePace(wave: number) {
  const extra = Math.floor(wave / 5);
  return { batch: 1 + extra, interval: Math.max(3, 10 - wave + 2 * extra) };
}
