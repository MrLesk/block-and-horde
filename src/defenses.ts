// Each defense fills one 12 × 12 map tile. The toolbar, field guide and
// canvas use the same pixel shapes so a selected block matches its preview.
// The turret swivels around (5, 4) while the feet stay on the ground.
export const turretBase = [
  ["#121426", "M3 5h5v2h2v1h1v1h1v3H8v-1H4v1H0V9h1V8h2z"],
  ["#495775", "M4 6h3v2h2v1h1v1h1v1H9v-1H3v1H1v-1h1V9h2z"],
  ["#b8d5eb", "M3 8h6v1H3zM1 10h2v1H1zM9 10h2v1H9z"],
  ["#f39831", "M4 9h4v1H4z"],
] as const;
export const turretHead = [
  ["#101325", "M2 0h5v1h1v1h4v4H8v1H1V6H0V2h1V1h1z"],
  ["#829ab9", "M7 3h4v2H7z"],
  ["#effaff", "M8 3h3v1H8z"],
  ["#b45523", "M1 2h1V1h5v5H1z"],
  ["#ffb32f", "M1 2h1V1h5v1H6v3H1z"],
  ["#fff292", "M2 1h4v1H2zM1 2h1v1H1z"],
  ["#172437", "M3 3h4v3H3z"],
  ["#48eaff", "M4 3h2v2H4z"],
  ["#e8ffff", "M4 3h1v1H4z"],
] as const;

export const defenses = {
  barricade: [
    ["#231925", "M0 1h1V0h3v1h4V0h3v1h1v10h-1v1H8v-1H4v1H1v-1H0z"],
    ["#7d3924", "M1 2h10v8H1z"],
    ["#d57935", "M1 2h10v2H1zM1 5h10v2H1zM1 8h10v2H1z"],
    ["#ffbf63", "M1 2h10v1H1zM1 5h7v1H1zM4 8h7v1H4z"],
    ["#512637", "M1 1h3v10H1zM8 1h3v10H8z"],
    ["#ab552d", "M1 1h2v10H1zM9 1h2v10H9z"],
    ["#ffdb87", "M1 1h2v1H1zM9 1h2v1H9zM2 3h1v1H2zM9 3h1v1H9zM2 8h1v1H2zM9 8h1v1H9z"],
  ],
  fortified: [
    ["#161528", "M0 0h12v12H0z"],
    ["#425779", "M1 1h10v10H1z"],
    ["#a9d8e6", "M1 1h10v2H1zM1 3h1v6H1zM10 3h1v6h-1z"],
    ["#253554", "M3 3h6v6H3z"],
    ["#7298b1", "M4 4h4v4H4zM1 9h10v1H1z"],
    ["#e2ffff", "M1 1h10v1H1zM4 4h4v1H4zM4 5h1v2H4z"],
    ["#1c2039", "M2 2h1v1H2zM9 2h1v1H9zM2 9h1v1H2zM9 9h1v1H9z"],
  ],
  spikes: [
    ["#131b29", "M0 1h3v2h1V0h4v3h1V1h3v11H0z"],
    ["#6c9dab", "M1 2h1v2h1v4H1zM5 1h1v2h1v5H4V4h1zM10 2h1v6H9V4h1z"],
    ["#efffee", "M1 2h1v4H1zM5 1h1v4H5zM4 4h1v3H4zM10 2h1v2h-1zM9 4h1v3H9z"],
    ["#265157", "M1 8h10v3H1z"],
    ["#4ed1af", "M1 8h10v1H1zM2 10h1v1H2zM9 10h1v1H9z"],
  ],
  blastwall: [
    ["#241728", "M0 1h4V0h4v1h4v11H0z"],
    ["#9f2438", "M1 2h10v9H1z"],
    ["#f44b37", "M1 2h10v6H1zM1 10h10v1H1z"],
    ["#ffb05b", "M1 2h10v1H1zM5 1h2v1H5z"],
    ["#28182b", "M1 8h10v2H1zM4 3h4v4H4z"],
    ["#ffe356", "M2 8h2v1H3v1H1V9h1zM6 8h2v1H7v1H5V9h1zM10 8h1v2H9V9h1z"],
    ["#fff2be", "M5 4h2v2H5z"],
  ],
  turret: [...turretBase, ...turretHead],
  snare: [
    ["#161428", "M0 2h3V1h2v4h2V1h2v1h3v6h-1v2H9v1H3v-1H1V8H0z"],
    ["#647b99", "M1 3h2v1h1v2h4V4h1V3h2v4h-1v2H8v1H4V9H2V7H1z"],
    ["#d9faff", "M1 3h1v2H1zM3 2h1v3H3zM8 2h1v3H8zM10 3h1v2h-1zM2 6h1v2H2zM9 6h1v2H9z"],
    ["#32223a", "M3 6h6v3H3z"],
    ["#ec7832", "M4 6h4v3H4zM2 8h1v1H2zM9 8h1v1H9z"],
    ["#ffdc62", "M4 6h4v1H4zM5 7h2v1H5zM4 9h4v1H4z"],
  ],
} as const;
