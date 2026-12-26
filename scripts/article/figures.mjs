// Static diagrams are readable in the Markdown edition. The website
// embeds the same diagrams with a few controls that work without scripts.
import { readFileSync } from "node:fs";
import { variants, debutOrder } from "../../src/infected.ts";
import { partition, targetRegions } from "../../src/regions/layout.ts";
import { startingWorld } from "../../test/workload.ts";

const ink = "#29243e",
  muted = "#5a5168",
  amber = "#ffcf63",
  mint = "#8aebc8",
  blue = "#9dcaff",
  rose = "#ffab98",
  lilac = "#c6b0f9",
  paper = "#fffcf5";
const palette = [
  mint,
  lilac,
  "#e3ea8a",
  blue,
  "#ff9b9b",
  "#92e691",
  "#b49af2",
  "#ffcb83",
  "#91ebed",
  "#ef9bd7",
  "#b8ea80",
  "#a1b9ff",
  "#ffa797",
];
const load = (name) => readFileSync("docs/article/" + name);
const data = (file) => "data:image/" + file.split(".").at(-1) + ";base64," + load(file).toString("base64");
export const report = JSON.parse(readFileSync("docs/benchmarks/regions-v10-100.json", "utf8"));
const terrain = data("ground.webp");
const frame = (x, y, w, h, fill = paper) =>
  `<rect x="${x}" y="${y + 3}" width="${w}" height="${h}" fill="${ink}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${ink}" stroke-width="2"/>`;
const text = (x, y, t, size = 18, color = ink, weight = 600, anchor = "middle") =>
  `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}">${t}</text>`;
const spr = (name, x, y, w = 42, h = (w * 24) / 21, flip = false) =>
  `<image x="${flip ? -x - w : x}" y="${y}" width="${w}" height="${h}" href="${data(name + ".png")}" style="image-rendering:pixelated"${flip ? ' transform="scale(-1 1)"' : ""}/>`;
const line = (d, style = "", color = ink) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" ${style}/>`;
const connector = (id, d, both = false, dash = false) =>
  line(
    d,
    `marker-end="url(#${id}-tip)" ${both ? 'marker-start="url(#' + id + '-tip)"' : ""} ${dash ? 'stroke-dasharray="5 5"' : ""}`,
  );
const box = (x, y, w, h, title, detail, fill) =>
  frame(x, y, w, h, fill) +
  text(x + w / 2, y + 25, title, 19) +
  text(x + w / 2, y + 46, detail, 15, ink, 400);
function figure(id, w, h, title, description, content) {
  const arrows = content.includes("marker-end=")
    ? `<defs><marker id="${id}-tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path fill="${ink}" d="M0 0L10 5 0 10Z"/></marker></defs>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="${id}-title ${id}-desc" font-family="Helvetica Neue,Arial,sans-serif">
<title id="${id}-title">${title}</title><desc id="${id}-desc">${description}</desc>
${arrows}${content}
</svg>`;
}

// An illustrated camp, with the same scene under three possible assignments.
// The measured cut of the arena belongs in the later 100-player section.
function shared() {
  const yellow = "#ffd061",
    green = "#86f1cb",
    purple = "#c5aeff",
    sky = "#88caff";
  const border = "#151125";
  const window = (cx, name, color) => {
    const x = cx - 86;
    const dots = [0, 1, 2]
      .map((n) => `<rect x="${x + 9 + n * 11}" y="341" width="6" height="6" fill="${border}"/>`)
      .join("");
    return (
      `<path d="M${cx} 298v35" fill="none" stroke="${color}" stroke-width="5"/>
      <rect x="${x - 3}" y="332" width="178" height="91" fill="${border}"/>
      <rect x="${x}" y="335" width="172" height="85" fill="${color}"/>
      <rect x="${x + 3}" y="353" width="166" height="64" fill="#241d36"/>${dots}` +
      spr("fighter", x + 7, 361, 40) +
      text(x + 104, 393, "Browser " + name, 21, color, 700)
    );
  };
  const cell = (x, w, letter, color) =>
    `<rect x="${x + 1.5}" y="4" width="${w - 3}" height="293" stroke="${border}" fill="none" stroke-width="8"/>
    <rect x="${x + 1.5}" y="4" width="${w - 3}" height="293" stroke="${color}" fill="none" stroke-width="4"/>` +
    window(x + w / 2, letter, color);
  const split = (replaced) =>
    cell(3, 198, "B", green) +
    cell(201, 198, replaced ? "E" : "C", replaced ? sky : yellow) +
    cell(399, 198, "D", purple);
  return figure(
    "shared",
    600,
    426,
    "One fight shared across browsers",
    "A view of the camp. Browser A can run a small room alone. In a larger match B, C and D can each run a different stretch of road. If C leaves, E can take over the middle.",
    `<image x="3" y="2" width="594" height="297" href="${data("siege.png")}" style="image-rendering:pixelated"/>
    <g class="assignment solo" display="none">${cell(3, 594, "A", yellow)}</g>
    <g class="assignment split">${split(false)}</g>
    <g class="assignment transfer" display="none">${split(true)}</g>`,
  );
}

// This is the recorded cut of the map, including the narrow strip at the
// entrance to the west camp. No player or zombie positions are invented.
function mapLayers() {
  const { regions } = report.map;
  const layers = ["owners", "players", "zombies"].map((kind, layer) => {
    const max = layer ? Math.max(...regions.map((r) => r[kind])) : 1;
    let content = "";
    for (const [i, r] of regions.entries()) {
      const { left, top, right, bottom } = r.rect;
      const x = left * 10,
        y = top * 10,
        w = (right - left) * 10,
        h = (bottom - top) * 10;
      const value = layer ? r[kind] : "P" + r.id;
      const color = layer === 1 ? "#67f7cf" : layer === 2 ? "#ff8b67" : palette[i];
      const alpha = layer ? (0.14 + Math.sqrt(value / max) * 0.82).toFixed(2) : 0.79;
      const narrow = w < 50;
      const size = narrow ? 27 : h < 62 ? 35 : 42;
      const label = `<g transform="translate(${x + w / 2},${y + h / 2})${narrow ? " rotate(-90)" : ""}">${text(0, size * 0.35, value, size, layer && value / max < 0.2 ? paper : "#1b162c", 800)}</g>`;
      content += `<g data-owner="${r.id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" fill-opacity="${alpha}" stroke="#161224" stroke-width="4"/>${label}</g>\n`;
    }
    return `<g class="layer ${kind}"${layer ? ' display="none"' : ""}>${content}</g>`;
  });
  return figure(
    "zones",
    840,
    600,
    "The thirteen areas of a 100-player game",
    "Each colored area belongs to one player’s browser. P1 opened the room and owns none of the areas. The counts come from a single pause in our local test.",
    `<rect width="840" height="600" fill="#121121"/><image width="840" height="600" href="${terrain}" opacity=".72" style="image-rendering:pixelated"/>${layers.join("\n")}`,
  );
}

function friends() {
  const link = (d, both, dash) => connector("friends", d, both, dash);
  return figure(
    "friends",
    456,
    286,
    "Three people start a game",
    "P1 opens the room. A WebSocket connects each browser to the room service during setup. In play, P2 and P3 communicate with P1 over WebRTC and keep backups.",
    box(129, 6, 198, 54, "Room service", "Introduces players", "#e3d8fa") +
      link("M228 65V121", true, true) +
      link("M128 32H72V215", false, true) +
      link("M328 32H384V215", false, true) +
      text(97, 94, "Join", 16, muted) +
      text(364, 94, "Join", 16, muted) +
      text(240, 96, "Check in", 15, muted, 500, "start") +
      box(124, 123, 208, 55, "P1 · Room owner", "Runs the whole fight", amber) +
      link("M159 183L130 219", true) +
      link("M297 183L326 219", true) +
      box(6, 221, 166, 55, "P2 · Friend", "Keeps a backup", mint) +
      box(284, 221, 166, 55, "P3 · Friend", "Keeps a backup", mint) +
      spr("fighter", 187, 214, 37) +
      spr("fighter", 230, 214, 37, 42, true) +
      text(228, 269, "Game data", 16, muted),
  );
}
function growth() {
  const parts = [20, 21, 100].map((n, index) => {
    const world = startingWorld(n, 435, "split");
    const areas = n === 20 ? 1 : targetRegions(n);
    const rects = n === 100 ? report.map.regions.map((r) => r.rect) : partition(world, areas);
    // Normalize both the current arena and the historical 100-player recording.
    const scale = 168 / Math.max(...rects.map((r) => r.right));
    const cuts = rects
      .map(
        ({ left: l, top: t, right: r, bottom: b }, i) =>
          `<rect x="${scale * l}" y="${scale * t}" width="${scale * (r - l)}" height="${scale * (b - t)}" fill="${n === 20 ? amber : palette[i]}" stroke="${ink}" stroke-width="1.7"/>`,
      )
      .join("");
    return `<g transform="translate(${5 + index * 202},0)">${text(84, 23, n + " players", 20)}<g transform="translate(0,39)">${cuts}</g>${text(84, 190, areas + (areas === 1 ? " owner" : " owners"), 19)}</g>`;
  });
  return figure(
    "growth",
    582,
    200,
    "How the work spreads",
    "At 20 players one browser normally runs the arena. With enough candidates, 21 players can split into three areas. In the 100-player test, 13 players ran one area each.",
    parts.join("") + connector("growth", "M179 100H199") + connector("growth", "M381 100H401"),
  );
}
function quorum() {
  const column = (x, name, saved, answer, color) => {
    const top = saved ? "Record 8" : "Record 7",
      bottom = answer ? top : "Offline";
    return (
      text(x, 26, name, 19) +
      frame(x - 59, 41, 118, 50, saved ? mint : "#e5dfef") +
      text(x, 73, top, 19) +
      (answer ? connector("quorum", `M${x} 97V142`) : line(`M${x} 98V116`, 'stroke-dasharray="4 4"')) +
      frame(x - 59, 144, 118, 50, color) +
      text(x, 176, bottom, 19)
    );
  };
  return figure(
    "quorum",
    432,
    252,
    "One backup connects both pairs",
    "A and B saved record 8. After the owner and A leave, B and C report. B still has record 8 while C has record 7. The new owner restores the newer complete copy from B.",
    column(73, "Backup A", true, false, "#efdfd6") +
      column(216, "Backup B", true, true, mint) +
      column(359, "Backup C", false, true, "#e5dfef") +
      text(73, 132, "Lost", 16, "#853d36", 600) +
      text(235, 123, "Reports", 15, muted, 400, "start") +
      connector("quorum", "M216 199V220") +
      text(216, 243, "Use B’s copy", 20),
  );
}
function clock() {
  const tiles = Array.from(
    { length: 12 },
    (_, i) => `<rect x="${9 + i * 21}" y="126" width="19" height="46" fill="#24856c"/>`,
  ).join("");
  return figure(
    "clock",
    456,
    221,
    "The browser page stalls for 700 milliseconds",
    "A background worker completes twelve steps in roughly 400 milliseconds. It waits during the next 300 milliseconds because the page cannot forward changes for backup.",
    text(9, 24, "Browser page", 19, ink, 650, "start") +
      frame(9, 36, 438, 44, "#ffc1ab") +
      text(228, 65, "Busy for 700 ms", 18) +
      text(9, 114, "Web Worker", 19, ink, 650, "start") +
      tiles +
      `<rect x="261" y="126" width="186" height="46" fill="#dfd8ec"/>` +
      '<rect x="83" y="130" width="100" height="36" fill="#146758"/>' +
      text(134, 155, "12 steps", 18, "white", 700) +
      text(354, 155, "Waiting", 18) +
      text(9, 201, "0", 16, muted, 500, "start") +
      text(260, 201, "400 ms", 16, muted, 500) +
      text(447, 201, "700 ms", 16, muted, 500, "end"),
  );
}

export const lineup = debutOrder.map((i) => variants[i]);
export const traits = [
  "Slow",
  "Fastest",
  "Long reach",
  "Breaks walls",
  "Chain bursts",
  "5 health",
  "Two tiles wide",
  "Fast &amp; tough",
];
function hordeFigure() {
  const people = lineup.map(({ wave, name }, i) => {
    const x = 73 + (i % 4) * 145,
      y = Math.floor(i / 4) * 176;
    // Keep the Colossus at 2× scale with its spikes clear of the wave label.
    const [size, bottom] = name === "Colossus" ? [98, 121] : [72, 116];
    return (
      text(x, y + 21, "Wave " + wave, 17, muted, 500) +
      spr(name.toLowerCase(), x - size / 2, y + bottom - (size * 24) / 21, size) +
      text(x, y + 135, name, 21) +
      text(x, y + 157, traits[i], 16, muted, 400)
    );
  });
  return figure(
    "horde",
    580,
    344,
    "Eight zombies in order of appearance",
    lineup.map((z) => z.name + " in wave " + z.wave).join(", ") + ".",
    people.join(""),
  );
}
function race() {
  return figure(
    "tiles",
    450,
    212,
    "Two players, one crate",
    "Player 9 stands on tile 41 in the west. Tile 42 with the crate and tile 43 with player 10 are in the east. Both players are one tile away.",
    frame(5, 35, 135, 166, "#ddedff") +
      frame(161, 35, 284, 166, "#d1f6e5") +
      text(73, 24, "West", 19) +
      text(303, 24, "East", 19) +
      line("M150 14V207 M303 39V198", 'stroke-dasharray="4 5"', muted) +
      text(73, 66, "P9", 21) +
      text(230, 66, "+25", 21) +
      text(375, 66, "P10", 21) +
      spr("fighter", 40, 68, 66) +
      spr("loot", 202, 71, 56, 70) +
      spr("fighter", 342, 68, 66, 75, true) +
      connector("tiles", "M107 115H186") +
      connector("tiles", "M338 115H275") +
      text(73, 183, "Tile 41", 18, muted, 500) +
      text(230, 183, "Tile 42", 18, muted, 500) +
      text(375, 183, "Tile 43", 18, muted, 500),
  );
}
function crossing() {
  const heads = [
    [74, "You", "Draw the game", lilac],
    [247, "East", "Send your view", mint],
    [420, "West", "Take over", blue],
  ].map(
    ([x, label, detail, color]) =>
      frame(x - 67, 5, 134, 63, color) +
      text(x, 30, label, 20) +
      text(x, 52, detail, 15, ink, 500) +
      line(`M${x} 75V377`, 'stroke-dasharray="4 5"', muted),
  );
  const arrow = (x, y, end, label) =>
    connector("crossing", `M${x} ${y}H${end}`) + text((x + end) / 2, y - 9, label, 16, ink, 500);
  return figure(
    "crossing",
    494,
    385,
    "Messages as you cross the border",
    "Your browser sends controls to the east. The east saves the departure, then sends the player to the west. The west saves the arrival and replies. The east continues to receive controls, forward them to the west and supply your view.",
    heads.join("") +
      arrow(74, 114, 247, "Send controls") +
      arrow(247, 164, 420, "Transfer player") +
      arrow(420, 214, 247, "Arrival saved") +
      arrow(74, 264, 247, "New controls") +
      arrow(247, 314, 420, "Forward controls") +
      arrow(247, 364, 74, "Update screen"),
  );
}
function view() {
  // Schematic view of a subset of the camera pages.
  let cells = "";
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 12; x++) {
      const watched = x >= 5 && x < 11 && y >= 2 && y < 7;
      const self = x === 1 && y === 8;
      const focus = watched && x >= 6 && x < 10 && y >= 3 && y < 6;
      cells += `<rect x="${11 + x * 35}" y="${11 + y * 30}" width="33" height="28" fill="${focus ? mint : watched ? "#cbe9df" : self ? rose : "#e2dfed"}"/>`;
    }
  return figure(
    "watch",
    440,
    320,
    "Watching a teammate across the map",
    "The coral block contains your downed character. The camera follows a living friend inside the dark frame. A pale mint margin prepares nearby blocks as they move.",
    cells +
      `<rect x="220" y="100" width="140" height="90" fill="none" stroke="${ink}" stroke-width="3"/>` +
      spr("fighter", 268, 105, 44) +
      text(290, 179, "Friend", 16) +
      line("M80 265H110") +
      frame(111, 247, 170, 34, paper) +
      text(196, 270, "Your character", 17),
  );
}
function route() {
  // Show the first three columns in the actual order used by Directory.
  const { regions } = report.map;
  const slot = (i, x, y, fill) => {
    const label = "P" + regions[i].id;
    return frame(x, y, 78, 46, fill ?? "#e6e2eb") + text(x + 39, y + 30, label, 20, fill ? ink : muted);
  };
  return figure(
    "route",
    442,
    202,
    "One message, two links",
    "P19 reaches P9 along a row. P9 reaches P16 in the same column. The other seven owners in the first row and all unrelated links are omitted.",
    slot(0, 8, 36, blue) +
      slot(1, 151, 36, amber) +
      slot(2, 294, 36) +
      slot(10, 8, 148, mint) +
      slot(11, 151, 148) +
      slot(12, 294, 148) +
      text(116, 22, "1. Along the row", 18) +
      connector("route", "M146 59H91") +
      connector("route", "M47 89V143") +
      text(65, 121, "2. Down the column", 18, ink, 600, "start") +
      text(407, 67, "+ 7", 19, muted),
  );
}
function recovery() {
  const station = (x, y, n, title, details, color) => {
    return (
      frame(x, y, 392, 62, color) +
      text(x + 30, y + 39, n, 24) +
      text(x + 61, y + 26, title, 19, ink, 650, "start") +
      text(x + 61, y + 48, details, 16, ink, 400, "start")
    );
  };
  return figure(
    "election",
    416,
    271,
    "How a room changes owners",
    "The remaining browsers reconnect for an election. The winner gets a new term number. Surviving area records let the team restore the game.",
    station(12, 4, 1, "Reconnect", "Guest browsers vote automatically.", "#fae1cb") +
      connector("election", "M42 71V98") +
      station(12, 99, 2, "Choose a room owner", "A new term cancels old instructions.", "#e4dcf9") +
      connector("election", "M42 166V193") +
      station(12, 194, 3, "Restore the fight", "The team checks its saved copies.", mint),
  );
}
function timing() {
  const runs = readFileSync("docs/benchmarks/regions-v10-attempts.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((row) => JSON.parse(row).summary);
  const samples = [20, 100, 200, 200].map((n, i) =>
    runs.find((s) => s.mode === "split" && s.players === n && s.visible === (i === 2 ? 2 : 10)),
  );
  const axis = 500,
    length = 428,
    px = length / 1150;
  const bars = samples.map(({ players, visible, ackP95 }, i) => {
    const y = 54 + i * 75,
      n = Math.round(ackP95[2]);
    const w = Math.round(n * px);
    return (
      text(14, y - 11, players + " players · " + visible + " views", 17, ink, 600, "start") +
      `<rect x="14" y="${y}" width="${length}" height="28" fill="#e1dfeb"/><rect x="14" y="${y}" width="${w}" height="28" fill="${n <= axis ? "#25836e" : "#a0402e"}"/>` +
      text(
        n > 850 ? w + 3 : w + 23,
        y + 20,
        n.toLocaleString("en-US") + " ms",
        17,
        n > 850 ? "white" : ink,
        700,
        n > 850 ? "end" : "start",
      )
    );
  });
  const x = Math.round(14 + axis * px);
  return figure(
    "latency",
    456,
    319,
    "Where the 500 millisecond target broke",
    "Each bar shows the player at the 95th percentile of reply times. The 200-player run with ten views missed the 500 millisecond target. The two-view run passed.",
    bars.join("") +
      Array.from({ length: 4 }, (_, i) => line(`M${x} ${49 + i * 75}v39`, 'stroke-dasharray="4 2"')).join(
        "",
      ) +
      text(x + 12, 43, "500 ms target", 16, muted, 600, "start"),
  );
}
export function illustrations() {
  const files = {
    shared: shared(),
    zones: mapLayers(),
    friends: friends(),
    growth: growth(),
    quorum: quorum(),
    clock: clock(),
    horde: hordeFigure(),
    tiles: race(),
    crossing: crossing(),
    watch: view(),
    route: route(),
    election: recovery(),
    latency: timing(),
  };

  return files;
}
