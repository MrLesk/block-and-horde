// Build the standalone reading copy and the website from one manuscript.
// No runtime JS, network fonts, or requests to the room service.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { marked } from "marked";
import { icon } from "../../src/art.ts";
import { crateReplay } from "../../docs/examples/area-crate.mjs";
import { illustrations, report, traits, lineup } from "./figures.mjs";

const origin = "https://blockandhorde.com";
const file = (path) => readFileSync(path, "utf8");
const escape = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const uri = (file, type) => "data:" + type + ";base64," + readFileSync(file, "base64");
function image(path, alt, style = "") {
  const buffer = readFileSync("docs/" + path);
  assert.equal(buffer.toString("ascii", 1, 4), "PNG");
  return `<img class="${style}" width="${buffer.readUInt32BE(16)}" height="${buffer.readUInt32BE(20)}" alt="${escape(alt)}" src="data:image/png;base64,${buffer.toString("base64")}">`;
}
const names = [
  ["the-game", "The game"],
  ["the-first-area-covers-the-whole-map", "Connecting friends"],
  ["when-the-arena-splits", "Splitting the map"],
  ["who-runs-the-fight", "100 players"],
  ["when-is-a-pickup-safe-to-show", "Backups"],
  ["two-players-one-crate", "The crate race"],
  ["what-the-browsers-tell-each-other", "Crossing a border"],
  ["when-the-room-owner-leaves", "Losing the host"],
  ["the-leaderboard", "Leaderboard"],
  ["how-fast-does-it-feel", "Performance"],
];
const check = process.argv.includes("--check");
function output(path, content) {
  if (check) assert.ok(file(path) === content, "Run npm run article to refresh " + path);
  else writeFileSync(path, content);
}
const diagrams = illustrations();
for (const [id, svg] of Object.entries(diagrams)) output("docs/article/" + id + ".svg", svg + "\n");
const rules = [];
function option(group, id, label, selected, aria = label) {
  return `<input class="choice" type="radio" name="${group}" id="${id}" aria-label="${aria}"${selected ? " checked" : ""}><label for="${id}">${label}</label>`;
}
function ownership(caption) {
  const cases = [
    ["solo", "Small room", "In a small room the browser that invites everyone runs the whole arena."],
    ["split", "Busy room", caption],
    [
      "transfer",
      "One leaves",
      "Browser C leaves. A backup lets E take over the camp. B and D can keep their streets.",
    ],
  ];
  for (const [id] of cases)
    rules.push(
      `#${id}:checked ~ .fight .assignment.${id},#${id}:checked ~ .owners-note .${id}{display:block}`,
    );
  return `<figure class="ownership"><fieldset class="switcher">
  <legend class="sr">How the work changes as players join and leave</legend>
  ${cases.map(([id, label]) => option("room", id, label, id === "split")).join("")}
  <div class="fight">${diagrams.shared}</div>
  <div class="owners-note" aria-live="polite">${cases.map(([id, , msg]) => `<span class="${id}">${msg}</span>`).join("")}</div>
  </fieldset></figure>`;
}
function zones(caption) {
  const opts = [
    ["owners", "Owners", caption],
    [
      "players",
      "Players",
      "Each number counts the players in that rectangle. P16’s area has 23. P7’s area has none.",
    ],
    [
      "zombies",
      "Zombies",
      "The wide area along the bottom, second from the left, has 212 zombies and no players. P7 still runs it.",
    ],
  ];
  for (const [id] of opts)
    rules.push(
      `#${id}:checked ~ .map-drawing .layer.${id},#${id}:checked ~ .map-notes .${id}{display:block}`,
    );
  const rows = report.map.regions
    .map((r) => `<tr><th scope="row">P${r.id}</th><td>${r.players}</td><td>${r.zombies}</td></tr>`)
    .join("");
  return `<figure id="area-map" class="zone-view"><fieldset class="switcher zones">
 <legend class="sr">What to show on the area map</legend>
 ${opts.map(([id, label], i) => option("layer", id, label, i === 0)).join("")}
 <div class="map-drawing">${diagrams.zones}</div>
 <div class="map-notes" aria-live="polite">${opts.map(([id, , msg]) => `<span class="${id}">${msg}</span>`).join("")}</div></fieldset>
 <div class="sr"><table><caption>People and zombies in each area of the test</caption><thead><tr><th>Owner</th><th>Players</th><th>Zombies</th></tr></thead><tbody>${rows}</tbody></table></div>
 </figure>`;
}
function camp(caption) {
  const scenes = [
    [
      "build",
      "Build",
      "A team of three finishes the perimeter. A green outline shows the next barricade.",
      "Each player starts with 16 barricades and 12 fortified walls. The green outline shows where the next block will go.",
    ],
    ["siege", "Defend", "Three friends in a camp under attack, with a supply crate outside.", caption],
    [
      "revive",
      "Revive",
      "P2 moves next to a downed teammate. P3 covers them from the other side of the camp.",
      "P2 needs two seconds beside you without taking a hit. P3 is holding the right side.",
    ],
  ];
  return `<figure class="camp"><fieldset class="switcher"><legend class="sr">Three scenes from one camp</legend>
 ${scenes.map(([id, title]) => option("camp", id, title, id === "siege")).join("")}
 ${scenes.map(([id, , alt, copy]) => `<div class="camp-stage ${id}">${image("article/" + id + ".png", alt)}<p>${copy}</p></div>`).join("")}
 </fieldset></figure>`;
}

function hordeList() {
  return `<ul class="mobile-lineup">${lineup.map(({ name, wave }, i) => `<li>${image("article/" + name.toLowerCase() + ".png", "")}<b>${name}</b><span>Wave ${wave}</span><small>${traits[i]}</small></li>`).join("")}</ul>`;
}

function visual(path, alt, caption) {
  const id = path.split("/").at(-1).split(".")[0];
  if (id === "zones") return zones(caption);
  if (id === "siege") return camp(caption);
  const diagram = diagrams[id];
  return `<figure class="${diagram ? "diagram" : "picture"} ${id}">${diagram ?? image(path, alt)}${id === "horde" ? hordeList() : ""}<figcaption>${caption}</figcaption></figure>`;
}
const story = {
  12: ["Both players move", "P9 and P10 are each one tile away. The crate is still there."],
  13: [
    "The east picks P10",
    "You won the race, but the latest record still shows the crate. Both tests rebuild the game from that record.",
  ],
  14: [
    "The result depends on who leaves",
    "Only the east has recorded your win. If it disappears now, your friend’s saved request wins instead.",
  ],
  15: ["The copies catch up", "All three backups now have record 8. Their replies are still on the way."],
  16: [
    "The replies reach the east",
    "The east has enough replies to send the new view. The update hasn’t reached your screen yet.",
  ],
  17: ["Your health bar changes", "You see 77 for the first time. P9’s health stays at 52."],
  26: [
    "You cross the line",
    "The east has sent your character to the west. Recovery can still find the transfer.",
  ],
  28: [
    "You’re in the west",
    "The west runs your character now. One P10 has the extra health, even after a failure.",
  ],
};
function replay(table) {
  const frames = crateReplay();
  assert.equal(frames.length, Object.keys(story).length);
  const buttons = frames
    .map(({ step }, i) => option("step", "step-" + step, step, i === 0, "Step " + step))
    .join("");
  const row = (name, a, b) =>
    `<div class="row-score"><span>${name}</span>${[a, b].map((hp, i) => `<span class="${hp === 77 ? "win" : "hp"}">P${i + 9}<b>${hp}</b></span>`).join("")}</div>`;
  const panels = frames
    .map(
      ({ step, writer, displayed, restored9, restored10, crates, hostLost9, hostLost10, hostLostCrates }) => {
        rules.push(`#step-${step}:checked ~ .panes #result-${step}{display:block}`);
        const [title, copy] = story[step];
        return `<div id="result-${step}" data-place="${writer}" data-shown="${displayed}" data-east="${restored9},${restored10},${crates}" data-room="${hostLost9},${hostLost10},${hostLostCrates}">
  <div class="readout"><span>Step ${step}</span><span>Your screen ${icon("heart")} <strong>${displayed}</strong></span></div>
  <h3>${title}</h3><p>${copy}</p>
  <p class="recover-title">Health after recovery at step ${step}</p>
  ${row("Room owner leaves", hostLost9, hostLost10)}
  ${row("East owner leaves", restored9, restored10)}</div>`;
      },
    )
    .join("\n");
  return `<div id="replay" class="race"><fieldset class="switcher">
 <legend>Replay the race</legend><p class="hint">You’re P10. Start at 12 and pick the next step. Each row tests a different browser leaving at that moment.</p>
 ${buttons}<div class="panes" aria-live="polite" aria-atomic="true">${panels}</div></fieldset></div>
 <div class="print-log">${table}</div>`;
}

function dataTable(token) {
  const cell = (c) => marked.parseInline(c.text);
  const head = token.header.map((c) => `<th scope="col">${cell(c)}</th>`).join("");
  const rows = token.rows
    .map(
      (row) =>
        `<tr><th scope="row">${cell(row[0])}</th>${row
          .slice(1)
          .map((c) => `<td>${cell(c)}</td>`)
          .join("")}</tr>`,
    )
    .join("\n");
  const name =
    token.header[0].text === "Step"
      ? "Replay of the crate race"
      : token.header[0].text === "Candidate"
        ? "Example area scores"
        : token.header[1].text === "Views"
          ? "Reply target across players"
          : "Middle player’s reply time";
  const table = `<table class="results" aria-label="${name}"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
  return token.header[0].text === "Step" ? replay(table) : table;
}

const tokens = marked
  .lexer(file("docs/architecture-article.md").replaceAll(origin + "/architecture#", "#"))
  .filter((t) => t.type !== "space");
const [headline, lead, context, hero, tagline] = tokens;
const title = escape(headline.text);
const description =
  "How we built Block &amp; Horde without a dedicated game server. See browsers divide the arena, share decisions and recover a match when a player leaves.";
const imgAlt = "Three players’ browsers run different stretches of the same road in Block &amp; Horde.";
const copy = (token) => marked.parser([token]).trim();
const caption = (t) => {
  assert.equal(t.tokens[0].type, "em");
  return marked.parseInline(t.tokens[0].text);
};
assert.equal(hero.tokens[0].href, "article/shared.svg");
const opening = ownership(caption(tagline));
const links = names
  .map(
    ([id, label], i) =>
      `<li><a href="#${id}"><span>${String(i + 1).padStart(2, "0")}</span> ${label}</a></li>`,
  )
  .join("");
const body = [];
let index = 0;
for (let i = 5; i < tokens.length; i++) {
  const t = tokens[i],
    first = t.tokens?.[0];
  if (t.type === "heading" && t.depth === 2) {
    const [id] = names[index++];
    if (index > 1) body.push("</section>");
    body.push(
      `<section id="${id}"><h2><span aria-hidden="true">${String(index).padStart(2, "0")}</span> ${escape(t.text)}</h2>`,
    );
  } else if (first?.type === "image") {
    body.push(visual(first.href, first.text, caption(tokens[++i])));
  } else if (t.type === "table") {
    body.push(dataTable(t));
  } else if (t.type === "hr") {
    body.push("</section>", copy(tokens[++i]).replace("<p>", '<p class="note">'));
  } else if (t.type === "paragraph" && first?.type === "link" && first.href.startsWith(origin + "/map?")) {
    body.push(copy(t).replace("<p>", '<p class="walk">'));
  } else body.push(copy(t));
}
assert.equal(index, names.length);
const fonts = [
  ["Jersey", "jersey-10"],
  ["Silkscreen", "silkscreen"],
];
const fontCSS = fonts
  .map(
    ([family, id]) =>
      `@font-face{font-family:${family};src:url(${uri("node_modules/@fontsource/" + id + "/files/" + id + "-latin-400-normal.woff2", "font/woff2")}) format("woff2");font-display:swap}`,
  )
  .join("\n");
const licenses = ["LICENSE", ...fonts.map(([, id]) => "node_modules/@fontsource/" + id + "/LICENSE")]
  .map((path) => file(path).replaceAll("--", "=="))
  .join("\n");
const markup = `<!doctype html>
<html lang="en" prefix="og: https://ogp.me/ns# article: https://ogp.me/ns/article#">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Block &amp; Horde</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#201a32">
<link rel="canonical" href="${origin}/architecture">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Block &amp; Horde">
<meta property="og:locale" content="en_US">
<meta property="og:url" content="${origin}/architecture">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="article:published_time" content="2026-12-13">
<meta property="article:modified_time" content="2026-12-18">
<meta property="article:section" content="Architecture">
<meta property="og:image" content="${origin}/share/architecture.jpg">
<meta property="og:image:url" content="${origin}/share/architecture.jpg">
<meta property="og:image:secure_url" content="${origin}/share/architecture.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${imgAlt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${origin}/share/architecture.jpg">
<meta name="twitter:image:alt" content="${imgAlt}">
<!-- Generated from docs/architecture-article.md by npm run article. -->
<style>
${fontCSS}
:root {--sky:url(${uri("docs/article/dusk.webp", "image/webp")})}
${file("scripts/article/style.css")}
${rules.join("\n")}
</style>
</head>
<body id="top">
<a class="skip" href="#the-game">Skip to the article</a>
<main><article>
<header>
<nav aria-label="Block and Horde">
<a href="${origin}/" class="wordmark">${image("article/fighter.png", "")}Block <span>&amp;</span> Horde</a>
<span class="map-link"><a href="${origin}/map">${icon("book")} Architecture map</a></span>
<a href="${origin}/" class="play">${icon("play")} Play the game</a>
</nav>
<div class="opening"><div class="intro">
<div class="kicker">Behind the game</div>
<h1>${title.replace("peer-to-peer", "<em>peer-to-peer</em>")}</h1>
${copy(lead)}
${copy(context)}
<div class="byline">By Alex <span>·</span> <time datetime="2026-12-13">13 Dec 2026</time> <span>·</span> Updated 18 Dec</div>
</div>
${opening}
</div></header>
<div class="reading">
<aside><div class="rail"><h2>In this article</h2><ol>${links}</ol><a class="to-map" href="${origin}/map">Explore the map ${icon("play")}</a></div>
<details class="contents"><summary>In this article</summary><ol>${links}</ol></details></aside>
<div class="story">
${body.join("\n")}
</div></div></article></main>
<footer><span>Block &amp; Horde</span><a href="#top">Back to the top ↑</a></footer>
<!--
${licenses}
-->
</body></html>
`;
output("docs/architecture-article.html", markup);
console.log(
  check ? "Checked standalone article" : "Built standalone article",
  Math.round(Buffer.byteLength(markup) / 1024),
  "KiB",
  index,
  "chapters",
  Object.keys(diagrams).length,
  "technical figures",
);
