// Each defense fills one 12 × 12 map tile. The toolbar, field guide and
// canvas use the same pixel shapes so a selected block matches its preview.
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
} as const;
