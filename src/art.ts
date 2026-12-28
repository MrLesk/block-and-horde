import { defenses } from "./defenses.ts";

const paths: Record<string, string> = {
  shield: "M6 1h4v1h3v1h2v6h-1v2h-2v2h-2v1H9v1H7v-1H6v-1H4v-2H2V9H1V3h2V2h3zM7 3v1H4v1H3v4h1v1h2v2h2v1h1v-1h1v-2h2V9h1V5h-1V4H9V3z",
  sliders: "M0 2h3V1h4v1h9v2H7v1H3V4H0zM0 7h9V6h4v1h3v2h-3v1H9V9H0zM0 12h5v-1h4v1h7v2H9v1H5v-1H0z",
  music: "M5 3h4V2h4V1h2v11h-1v1h-1v1h-3v-1H9v-3h1V9h3V5H9v1H7v7H6v1H5v1H2v-1H1v-3h1v-1h3z",
  play: "M3 1h2v1h2v1h2v1h2v1h2v2h2v2h-2v2h-2v1H9v1H7v1H5v1H3z",
  team: "M3 2h4v1h1v4H7v1H3V7H2V3h1zM2 9h6v1h2v4H0v-4h2zM10 3h3v1h1v3h-1v1h-3V7H9V4h1zM10 9h4v1h2v4h-5V10h-1z",
  sound:
    "M0 6h3V5h2V3h2V2h1v12H7v-1H5v-2H3v-1H0zM10 5h1v1h1v4h-1v1h-1zM12 2h1v1h1v1h1v2h1v4h-1v2h-1v1h-1v1h-1v-2h1v-2h1V6h-1V4h-1z",
  mute: "M0 6h3V5h2V3h2V2h1v12H7v-1H5v-2H3v-1H0zM10 5h2v2h2V5h2v2h-2v2h2v2h-2V9h-2v2h-2V9h2V7h-2z",
  expand: "M1 1h6v2H3v4H1zM9 1h6v6h-2V3H9zM1 9h2v4h4v2H1zM13 9h2v6H9v-2h4z",
  shrink: "M1 5h4V1h2v6H1zM9 1h2v4h4v2H9zM1 9h6v6H5v-4H1zM9 9h6v2h-4v4H9z",
  pause: "M3 2h4v12H3zM9 2h4v12H9z",
  book: "M0 2h6v1h4V2h6v11h-6v1H6v-1H0zM2 4v7h4v1h1V5H6V4zM14 4h-4v1H9v7h1v-1h4z",
  code: "M4 3h2v2H4v2H2v2h2v2h2v2H4v-2H2V9H0V7h2V5h2zM10 3h2v2h2v2h2v2h-2v2h-2v2h-2v-2h2V9h2V7h-2V5h-2zM8 3h2v4H9v3H8v3H6V9h1V6h1z",
  close:
    "M2 1h2v2h2v2h1v1h2V5h1V3h2V1h2v3h-1v2h-2v1h-1v2h1v1h2v2h1v3h-2v-2h-2v-2H9v-1H7v1H6v2H4v2H2v-3h1v-2h2V9h1V7H5V6H3V4H2z",
  heart:
    "M2 2h4v1h1v1h2V3h1V2h4v1h1v1h1v4h-1v1h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4v-1H3v-1H2V9H1V8H0V4h1V3h1z",
  skull:
    "M4 1h8v1h2v2h1v6h-2v2h-1v3h-2v-2H9v2H7v-2H6v2H4v-3H3v-2H1V4h1V2h2zM3 6v3h4V6zm6 0v3h4V6zm-2 4v1h2v-1z",
  target:
    "M7 0h2v2h2v1h2v2h1v2h2v2h-2v2h-1v2h-2v1H9v2H7v-2H5v-1H3v-2H2V9H0V7h2V5h1V3h2V2h2zm-2 4v1H4v6h1v1h6v-1h1V5h-1V4zM7 7h2v2H7z",
  lock: "M5 1h6v1h2v5h2v8H1V7h2V2h2zm0 6h6V3H5zm2 2v4h2V9z",
  hammer:
    "M4 1h5v1h2v2h2v1h1V4h2v4h-1v2h-3V8h-2V7H9V6H7V4H5V3H2zM6 6h1v1h2v1H8v2H6v2H4v2H3v1H1v-1H0v-2h1v-1h1V9h2V8h2z",
  turn: "M2 5h2V3h2V2h6V0l4 4-4 4V5H6v1H5v5h1v1h5v-2h3v3h-2v2H5v-1H3v-2H2z",
  remove: "M1 6h14v4H1z",
  cup: "M3 1h10v2h3v5h-2v1h-3v1H9v3h3v2H4v-2h3v-3H5V9H2V8H0V3h3zM2 5v2h2V5zm10 0v2h2V5z",
  copy: "M5 0h10v12h-2V2H5zM1 4h10v12H1zM3 6v8h6V6z",
  share: "M7 0h2v2h2v2h2v2h-3V5H9v6H7V5H6v1H3V4h2V2h2zM1 8h4v2H3v4h10v-4h-2V8h4v8H1z",
  restart: "M5 2h7v1h2v2h1v6h-1v2h-2v1H5v-1H3v-2h3v1h5v-1h1V5h-1V4H6v1H5v1h2v2H1V2h2v2h1V3h1z",
};
// Layered pixel art for the equipment buttons.
const equipmentArt: Record<string, string> = {
  launcher: `<g transform="scale(.5)">
    <path fill="#100f1c" d="M0 10h4v2h5v-2h4V9h-1V6h2V5h7v1h1v3h-1v1h5V8h3v2h3v9h-7v4h-4v1h-2v1h-6v-1h-2v-2h-1v4H5v-4h1v-3h1v-2H5v1H4v2H0z"/>
    <path fill="#aa5830" d="M1 11h2v2h7v3H4v1H3v2H1z"/>
    <path fill="#ffbe45" d="M1 11h2v2h7v1H3v2H1z"/>
    <path fill="#39435e" d="M7 14h5v4H9v2H8v2H7v3H6v-3h1v-3h1v-3H7zM14 9h6v2h-6zM20 13h8v5h-8zM29 11h2v7h-2zM22 18h2v4h-2z"/>
    <path fill="#8196af" d="M10 11h10v2H10zM15 7h5v2h-5zM21 11h7v2h-7zM29 11h2v3h-2zM21 16h7v1h-7zM7 19h2v3H7zM6 22h2v2H6zM22 19h1v2h-1z"/>
    <path fill="#ffeac1" d="M14 6h6v1h-6zM10 11h10v1H10zM21 11h7v1h-7zM29 11h2v1h-2z"/>
    <path fill="#100f1c" d="M13 12h6v1h2v2h1v6h-1v2h-2v1h-6v-1h-2v-2h-1v-6h1v-2h2zM23 13h1v2h-1zM26 13h1v2h-1z"/>
    <path fill="#ad432b" d="M13 13h6v1h1v1h1v6h-1v1h-1v1h-6v-1h-1v-1h-1v-6h1v-1h1z"/>
    <path fill="#f98a2c" d="M12 15h1v-1h6v1h1v5h-1v1h-6v-1h-1z"/>
    <path fill="#ffce55" d="M13 13h6v1h1v2h-8v-2h1zM12 17h1v3h-1zM15 17h2v4h-2zM19 17h1v3h-1z"/>
    <path fill="#fff3ac" d="M13 14h5v1h-5z"/>
    <path fill="#ff613b" d="M20 6h1v3h-1zM27 9h1v1h-1z"/>
  </g>`,
  armor: `<path fill="#438ac4" d="M6 0h4v1h3v1h2v7h-1v2h-1v1h-1v1h-1v1H9v1H7v-1H5v-1H4v-1H3v-1H2V9H1V2h2V1h3z"/>
    <path fill="#92eeff" d="M6 0h4v1h3v1h2v2h-2V3h-3V2H6v1H3v6H2V8H1V2h2V1h3z"/>
    <path fill="#1e497c" d="M6 2h4v1h3v6h-1v2h-2v1H9v1H7v-1H6v-1H4V9H3V3h3z"/>
    <path fill="#55c8ff" d="M6 4h2v7H7v-1H6V9H5V5h1z"/>
    <path fill="#3281d3" d="M8 4h2v1h1v4h-1v1H9v1H8z"/>
    <path fill="#edfdff" d="M6 0h4v1H6zM3 1h2v1H3zM1 2h2v2H1z"/>`,
  sniper: `<g transform="scale(.5)">
    <path fill="#100f1c" d="M0 14h6v1h2v-3H6V7h4v1h2V6h3v2h1V6h5v7h-3v1h9v-1h5v6h-5v-1h-6v2h-4v4h-5v-4h-1v2h-1v2H6v-3h1v-1H5v1H4v2H0z"/>
    <path fill="#7551a7" d="M1 15h4v1h5v3H8v-1H5v1H3v2H1zM8 19h2v2H9v2H7v-2h1zM15 16h5v3h-5z"/>
    <path fill="#c798ff" d="M1 15h4v1h4v1H1zM15 16h5v1h-5z"/>
    <path fill="#7787a7" d="M7 8h2v1h8V8h2v4h-2v-1H9v1H7zM10 12h1v2h-1zM15 12h1v2h-1zM9 14h9v2h-3v2H9zM13 19h3v3h-3zM20 15h8v-1h3v4h-3v-1h-8z"/>
    <path fill="#e1e9fa" d="M7 8h2v1H7zM10 9h6v1h-6zM10 14h8v1h-8zM20 15h8v1h-8zM28 14h3v1h-3z"/>
    <path fill="#ffae49" d="M18 7h2v5h-2z"/><path fill="#fff3ba" d="M18 7h2v2h-2z"/>
  </g>`,
  shotgun: `<path fill="#100f1c" d="M0 8h2V7h2V5h3V4h5V3h4v5h-3v2H9v1H6v1H4v2H0z"/>
    <path fill="#905338" d="M1 9h2V8h3v2H4v1H3v2H1z"/>
    <path fill="#e69a50" d="M1 9h2V8h2v1H3v1H1z"/>
    <path fill="#798ba3" d="M5 6h3V5h5V4h2v3h-3v1H8v1H5z"/>
    <path fill="#f3f5d6" d="M5 6h3v1H5zM8 5h5v1H8zM13 4h2v1h-2z"/>
    <path fill="#e4542c" d="M8 7h4v2H8z"/><path fill="#ffb553" d="M8 7h3v1H8z"/>`,
  bazooka: `<path fill="#111021" d="M0 4h4v1h4V3h4v1h2V3h2v8h-3v-1h-3v3H7v-2H5v2H2v-3H0z"/>
    <path fill="#56744b" d="M1 5h2v1h11v3H1zM9 4h2v1H9z"/>
    <path fill="#c6dc79" d="M1 5h2v2H1zm3 1h8v1H4z"/>
    <path fill="#796377" d="M3 10h1v2H3zm5 0h1v2H8zM12 5h2v4h-2z"/>
    <path fill="#ff733a" d="M14 4h1v6h-1zM6 6h2v3H6z"/>
    <path fill="#ffeda4" d="M6 6h2v1H6zM14 4h1v2h-1z"/>`,
  minigun: `<path fill="#100f1c" d="M0 5h2V3h5v1h2V3h2v1h5v7h-5v1H9v-1H7v2H6v1H2v-1H1v-3H0z"/>
    <path fill="#687493" d="M1 6h2V4h3v1h9v5H6v2H2V9H1z"/>
    <path fill="#b9d1de" d="M3 4h3v1H3zM7 5h8v1H7zM7 8h8v1H7z"/>
    <path fill="#282137" d="M7 6h8v1H7zM7 9h8v1H7z"/>
    <path fill="#e59936" d="M2 9h4v3H5v1H3v-1H2zm7-5h2v7H9zm4 1h1v5h-1z"/>
    <path fill="#fff69f" d="M2 9h4v1H2zm7-5h2v2H9zm4 1h1v2h-1z"/>`,
  flamethrower: `<path fill="#100f1c" d="M0 6h1V4h6v1h2V4h4v2h2V5h1v5h-3v1h-2v2H9v-2H7v3H4v-3H1V9H0z"/>
    <path fill="#ad4837" d="M1 6h1V5h4v1h1v3H6v1H2V9H1z"/>
    <path fill="#fe7949" d="M2 5h4v1H3v2H2zM5 8h1v1H5z"/>
    <path fill="#f3bd4d" d="M3 5h1v5H3zM14 6h1v3h-1z"/>
    <path fill="#72859b" d="M7 6h3V5h2v2h2v2H7zM5 11h1v2H5zm5 0h1v1h-1z"/>
    <path fill="#d0dae2" d="M8 6h2V5h2v1h-1v1H8z"/>
    <path fill="#fff1ba" d="M14 6h1v1h-1z"/>`,
  grenade: `<path fill="#100f1c" d="M5 0h6v1h2v1h1v3h-2v1h1v2h1v5h-2v2h-2v1H5v-1H3v-2H2v-2H1V7h1V5h2V4h1z"/>
    <path fill="#829998" d="M6 1h5v1h2v2h-1V3H9v2H6z"/>
    <path fill="#f3eed1" d="M6 1h4v1H6z"/>
    <path fill="#506346" d="M5 5h5v1h2v2h1v4h-2v2H9v1H5v-1H4v-1H3v-2H2V7h1V6h2z"/>
    <path fill="#93b454" d="M5 5h4v1h2v2H3V6h2zM3 9h7v3H8v1H5v-1H4v-1H3z"/>
    <path fill="#d2e782" d="M5 6h3v1H5zm-1 4h2v1H4z"/>
    <path fill="#ffb434" d="M2 8h11v1H2z"/>
    <path fill="#ffe89a" d="M3 8h4v1H3z"/>`,
  pistol: `<path fill="#100f1c" d="M1 3h12v1h2v5H9v2H6v3H1v-3h1V8H1z"/>
    <path fill="#985144" d="M3 7h3v3H5v3H2v-2h1z"/>
    <path fill="#ed9551" d="M3 9h1v2H3zm0 3h2v1H3z"/>
    <path fill="#8597ad" d="M2 4h11v1h1v3H2zM6 9h2v1H6z"/>
    <path fill="#fcf3dc" d="M2 4h10v1H2zm1 1h2v1H3z"/>
    <path fill="#ffb03d" d="M12 5h2v3h-2z"/> `,
  uzi: `<g transform="scale(.5)">
    <path fill="#100f1c" d="M0 6h2V3h5v3h4V4h6v2h4V3h4v3h1v2h6v6h-6v3h-6v3h-5v4h-1v5H8v-5H7v-8H2v-2H0zM15 16v2h3v-2z"/>
    <path fill="#3c465e" d="M1 7h24v5h-1v4h-7v-2h-3v9H8v-8H3v-2H1zM9 24h4v4H9zM26 9h5v4h-5z"/>
    <path fill="#8294ab" d="M2 7h22v4H2zM3 4h2v2H3zM12 5h4v1h-4zM22 4h2v2h-2zM3 13h5v1H3zM8 15h1v7H8zM9 24h2v3H9zM26 9h5v2h-5z"/>
    <path fill="#dbe4e9" d="M2 7h21v1H2zM3 9h2v1H3zM26 9h5v1h-5zM9 24h1v3H9z"/>
    <path fill="#202539" d="M10 9h7v3h-7zM10 15h3v6h-3zM17 12h1v3h-1zM20 12h1v3h-1zM23 12h1v3h-1zM27 9h1v4h-1z"/>
    <path fill="#ffb346" d="M12 10h4v1h-4zM8 12h2v1H8z"/>
  </g>`,
};
for (const [name, layers] of Object.entries(defenses)) {
  equipmentArt[name] =
    '<g transform="translate(2 2)">' +
    layers.map(([fill, d]) => '<path fill="' + fill + '" d="' + d + '"/>').join("") +
    "</g>";
}
export const icon = (name: string) =>
  '<svg class="icon ' +
  name +
  '" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges">' +
  (equipmentArt[name] ?? '<path d="' + paths[name] + '"/>') +
  "</svg>";
// Draw the two-color marquee on its own pixel grid, including a stepped
// black keyline, relief, broken paint and the amber separator.
const alphabet: Record<string, string[]> = {
  B: [
    "11111110",
    "11111111",
    "11100111",
    "11100111",
    "11111110",
    "11111111",
    "11100111",
    "11100111",
    "11100111",
    "11111111",
    "11111110",
  ],
  L: [
    "1110000",
    "1110000",
    "1110000",
    "1110000",
    "1110000",
    "1110000",
    "1110000",
    "1110000",
    "1110000",
    "1111111",
    "1111111",
  ],
  O: [
    "01111110",
    "11111111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11111111",
    "01111110",
  ],
  C: [
    "01111110",
    "11111111",
    "11100111",
    "11100111",
    "11100000",
    "11100000",
    "11100000",
    "11100111",
    "11100111",
    "11111111",
    "01111110",
  ],
  K: [
    "11100111",
    "11100111",
    "11100111",
    "11101110",
    "11111100",
    "11111000",
    "11111100",
    "11101110",
    "11100111",
    "11100111",
    "11100111",
  ],
  H: [
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11111111",
    "11111111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
  ],
  R: [
    "11111110",
    "11111111",
    "11100111",
    "11100111",
    "11100111",
    "11111110",
    "11111000",
    "11111100",
    "11101110",
    "11100111",
    "11100111",
  ],
  D: [
    "11111100",
    "11111110",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11100111",
    "11111110",
    "11111100",
  ],
  E: [
    "1111111",
    "1111111",
    "1110000",
    "1110000",
    "1111110",
    "1111110",
    "1110000",
    "1110000",
    "1110000",
    "1111111",
    "1111111",
  ],
  "&": [
    "01111000",
    "11001100",
    "11001100",
    "01111000",
    "11100011",
    "11011011",
    "11001110",
    "11000110",
    "01111011",
  ],
};
export function marque() {
  const width = 154, height = 96;
  const data = new Uint8Array(width * height * 4);
  function rect(x: number, y: number, w: number, h: number, color: string) {
    const rgb = parseInt(color.slice(1), 16);
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const offset = (j * width + i) * 4;
        data[offset] = rgb >> 16;
        data[offset + 1] = rgb >> 8;
        data[offset + 2] = rgb;
        data[offset + 3] = 255;
      }
    }
  }
  const black = "#100e19";
  function word(label: string, top: number, pal: string[], unit = 3) {
    const mask = new Uint8Array(width * height);
    let x = Math.floor(
      (width - (Array.from(label).reduce((a, l) => a + alphabet[l][0].length + 1, 0) - 1) * unit) / 2,
    );
    for (const letter of label) {
      const shape = alphabet[letter];
      shape.forEach((row, j) =>
        [...row].forEach((on, i) => {
          if (on === "1")
            for (let k = 0; k < unit; k++)
              mask.fill(
                1,
                x + i * unit + (top + j * unit + k) * width,
                x + i * unit + unit + (top + j * unit + k) * width,
              );
        }),
      );
      x += unit * (shape[0].length + 1);
    }
    function stamp(dx: number, dy: number, r: number, color: string) {
      mask.forEach((v, i) => {
        if (v) rect((i % width) + dx - r, Math.floor(i / width) + dy - r, r * 2 + 1, r * 2 + 1, color);
      });
    }
    stamp(0, 0, 2, black);
    stamp(0, 3, 2, black);
    stamp(0, 4, 1, black);
    for (let d = 3; d >= 1; d--) stamp(0, d, 0, pal[3]);
    mask.forEach((v, i) => {
      if (!v) return;
      const x = i % width,
        y = Math.floor(i / width);
      let color = !mask[i - width]
        ? pal[0]
        : !mask[i + width]
          ? pal[2]
          : y > top + unit * 7
            ? pal[2]
            : pal[1];
      if (unit === 3) {
        const r = (Math.imul(i * 173 + 213, 41497) >>> 5) % 97;
        if (r === 0 || r === 1) color = pal[3];
        if ((r === 7 || r === 9) && (!mask[i - 1] || !mask[i + 1])) color = black;
      }
      rect(x, y, 1, 1, color);
    });
  }
  word("BLOCK", 4, ["#fffef2", "#fff3ce", "#efcf9d", "#9d7460"]);
  word("HORDE", 54, ["#ff9752", "#ff5334", "#f03628", "#8c1f26"]);
  for (const x of [13, 89]) {
    rect(x - 2, 42, 56, 8, black);
    rect(x, 45, 52, 3, "#bc4826");
    rect(x, 44, 52, 2, "#ffae3e");
  }
  word("&", 36, ["#fff079", "#ffca49", "#ffac30", "#ad4925"], 2);
  return { width, height, data };
}
export function embers() {
  const layer = document.getElementById("embers")!;
  for (let i = 0; i < 42; i++) {
    const spark = document.createElement("b");
    spark.style.cssText =
      "left:" +
      Math.random() * 100 +
      "%;bottom:" +
      Math.random() * 65 +
      "%;animation-delay:-" +
      Math.random() * 10 +
      "s;animation-duration:" +
      (5 + Math.random() * 8) +
      "s";
    layer.append(spark);
  }
}
