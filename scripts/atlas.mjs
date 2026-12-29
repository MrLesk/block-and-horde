import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { preview, siteIcon } from "../src/share.ts";
import { GAME_VERSION } from "../src/version.ts";

export const covers = ["cover-dusk.png", "cover-paper.png"];
export async function mapSource() {
  const files = [];
  async function visit(root) {
    for (const entry of await readdir(join("groma", root), { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const name = join(root, entry.name);
      if (entry.isDirectory()) await visit(name);
      else if (
        entry.isFile() &&
        (name === "config.json" || name.endsWith(".theme.json") || name.endsWith(".md"))
      ) {
        files.push([name, await readFile(join("groma", name))]);
      }
    }
  }
  await visit("");
  return files.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}
export async function mapFingerprint() {
  const hash = createHash("sha256");
  for (const [name, content] of await mapSource())
    hash.update(name).update("\0").update(content).update("\0");
  return hash.digest("hex");
}
export function readSnapshot(html) {
  const body = html.match(/<script type="application\/json" id="world">(.+?)<\/script>/s)?.[1];
  assert.ok(body, "Missing Groma snapshot");
  return { body, snapshot: JSON.parse(body) };
}

export async function atlasFiles() {
  const files = new Map();
  for (const file of ["index.html", "render.js", ...covers]) {
    const path = "assets/atlas/" + file;
    files.set(
      "atlas/" + file,
      file.endsWith(".png") ? await readFile(path) : gunzipSync(await readFile(path + ".gz")),
    );
  }
  const html = files.get("atlas/index.html").toString();
  const hash = await mapFingerprint();
  assert.ok(
    html.includes('name="map-content" content="' + hash + '"') &&
      html.includes('name="game-version" content="' + GAME_VERSION + '"'),
    "The architecture map has changed. Run npm run map:export after reviewing it.",
  );
  return files;
}

const paths = [
  ["join-a-friend", "team", "blue"],
  ["split-the-arena", "expand", "violet"],
  ["claim-a-crate", "heart", "orange"],
  ["cross-a-border", "turn", "blue"],
  ["build-across-areas", "hammer", "yellow"],
  ["replace-the-host", "restart", "pink"],
  ["save-a-score", "cup", "yellow"],
];
const escape = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function mapPage(files) {
  const { icon } = await import("../src/art.ts");
  const {
    snapshot: { world },
  } = readSnapshot(files.get("atlas/index.html").toString());
  const text = (path) => readFile(path, "utf8");
  const [template, styles, script, jersey, silk, ...licenses] = await Promise.all([
    text("src/map/index.html"),
    text("src/map/style.css"),
    text("src/map/guide.js"),
    readFile("node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2"),
    readFile("node_modules/@fontsource/silkscreen/files/silkscreen-latin-400-normal.woff2"),
    text("LICENSE"),
    text("node_modules/@fontsource/jersey-10/LICENSE"),
    text("node_modules/@fontsource/silkscreen/LICENSE"),
  ]);
  const font = (buffer) => "data:font/woff2;base64," + buffer.toString("base64");
  const walks = paths
    .map(([id, glyph, tone]) => {
      const f = world.flows.find((item) => item.id === id);
      assert.ok(f, "Missing walkthrough " + id);
      return `<a class="choice" href="/map?flow=${id}" style="--tone:var(--${tone})">${icon(glyph)}${escape(f.title)}</a>`;
    })
    .join("\n");
  const plain = world.flows
    .map(
      (flow) =>
        `<details><summary>${escape(flow.title)}</summary><ol>${flow.steps.map((step) => "<li>" + escape(step.action) + "</li>").join("")}</ol></details>`,
    )
    .join("\n");
  const parts = [...world.elements, ...world.groups].map(
    ({ id, kind = "group", parent, group, title, overview, technology, color, description }) => ({
      id,
      kind,
      parent,
      group,
      title,
      overview,
      technology,
      color,
      description,
    }),
  );
  const guide = JSON.stringify({ parts, flows: world.flows }).replaceAll("<", "\\u003c");
  const tags = preview({
    path: "/map",
    card: "map",
    title: "Inside Block &amp; Horde — Interactive architecture map",
    description:
      "Follow a player, a crate and a host change through seven interactive walks across the browsers running a decentralized peer-to-peer zombie game.",
    alt: "A red map pin marks the besieged fortress. Leviathan bursts through the road outside its gates.",
  });
  return template
    .replace("<!-- MAP_PREVIEW -->", () => tags + "\n" + siteIcon)
    .replace("/* MAP_CSS */", () => styles.replace("JERSEY", font(jersey)).replace("SILK", font(silk)))
    .replace(/ICON\((\w+)\)/g, (_, name) => icon(name))
    .replace("<!-- WALKS -->", () => walks)
    .replace("<!-- TEXT_VERSION -->", () => plain)
    .replace("MAP_DATA", () => guide)
    .replace("/* MAP_JS */", () => script.replaceAll("</script", "<\\/script"))
    .replace("</head>", () => "<!--\n" + licenses.join("\n").replaceAll("--", "==") + "\n-->\n</head>");
}

export async function mapFiles() {
  const files = await atlasFiles();
  // Groma embeds five full desktop fonts for offline use. The site's map
  // already specifies system fallbacks, including monospace for code.
  const viewer = files
    .get("atlas/index.html")
    .toString()
    .replace(/@font-face \{[^}]+?data:font\/ttf[^}]+\}/g, "")
    .replace("<html><head>", '<html lang="en"><head>' + siteIcon)
    .replace(
      '<nav class="controls tabs">',
      '<nav class="controls tabs" role="tablist" aria-label="Map details">',
    );
  files.set("atlas/index.html", viewer);
  files.set("map.html", await mapPage(files));
  return files;
}
