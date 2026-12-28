import { menuTemplates } from "../src/menu-markup.ts";
import { PNG } from "pngjs";
import sharp from "sharp";
import { icon, marque } from "../src/art.ts";
import { build, transform } from "esbuild";
import { basename, resolve } from "node:path";
import { createHash } from "node:crypto";
import { copyFile, readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { origin as siteOrigin, shareTags, siteIcon } from "../src/share.ts";
import { mapFiles } from "./atlas.mjs";
const text = (path) => readFile(path, "utf8");
const data = async (type, path) => "data:" + type + ";base64," + (await readFile(path)).toString("base64");
export async function actorSheet(url) {
  const bytes = await readFile("assets/actors.webp");
  const { sha256, ...frames } = JSON.parse(await text("assets/actors.json"));
  if (createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw Error("Sprite coordinates and pixels differ. Run npm run sprites:build.");
  return {
    __ACTORS__: JSON.stringify(url ?? "data:image/webp;base64," + bytes.toString("base64")),
    __FRAMES__: JSON.stringify(frames),
  };
}
export const cardNames = ["home", "invite", "challenge", "architecture", "map"];
export async function articleFiles() {
  // The reading copy stays self-contained. On the site let the browser load
  // illustrations independently and share repeated drawings by content.
  const images = new Map();
  images.set("article/dusk.avif", readFile("assets/site/dusk.avif"));
  const html = (await text("docs/architecture-article.html"))
    .replaceAll('<a href="' + siteOrigin + "/", '<a href="/')
    .replace(/--sky:url\([^)]+\)/, "--sky:url(/article/dusk.avif)")
    .replace(/data:image\/(png|webp);base64,([a-zA-Z0-9+/=]{4096,})/g, (_, ext, encoded) => {
      const bytes = Buffer.from(encoded, "base64");
      const id = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      // Keep every pixel of the screenshots. The terrain behind the vector
      // labels, like the sky, is a softer background.
      const path = "article/" + id + (ext === "png" ? ".webp" : ".avif");
      if (!images.has(path)) {
        const image = sharp(bytes);
        const output =
          ext === "png" ? image.webp({ lossless: true, effort: 5 }) : image.avif({ quality: 52, effort: 5 });
        images.set(path, output.toBuffer());
      }
      return "/" + path;
    })
    .replaceAll('src="/article/', 'loading="lazy" src="/article/');
  const files = new Map(await Promise.all(Array.from(images, async ([key, bytes]) => [key, await bytes])));
  files.set("architecture.html", html);
  return files;
}
export function logo() {
  const { width, height, data } = marque();
  return (
    "data:image/png;base64," + PNG.sync.write({ width, height, data: Buffer.from(data) }).toString("base64")
  );
}
// The game script includes the separately compiled coordinator worker.
export async function coordinatorSource(test = false) {
  const result = await build({
    entryPoints: ["src/regions/coordinator.worker.ts"],
    format: "iife",
    bundle: true,
    target: "es2022",
    minify: true,
    write: false,
    define: { __TEST__: JSON.stringify(!!test) },
  });
  return result.outputFiles[0].text;
}
async function gameSource({
  test = false,
  hosted = false,
  external = false,
  openGameServer = "",
  ranked = hosted || !!openGameServer,
} = {}) {
  const result = await build({
    entryPoints: external ? { main: "src/main.ts", menu: "src/menu.ts" } : ["src/main.ts"],
    format: external ? "esm" : "iife",
    splitting: external,
    chunkNames: "shared",
    outdir: "dist",
    bundle: true,
    target: "es2022",
    minify: true,
    write: false,
    define: {
      ...(await actorSheet(external ? "/actors.webp" : undefined)),
      __COORDINATOR__: JSON.stringify(await coordinatorSource(test)),
      __TEST__: JSON.stringify(!!test),
      __PREVIOUS__: JSON.stringify(test === "previous"),
      __HOSTED__: JSON.stringify(hosted),
      __RANKED__: JSON.stringify(ranked),
      __OPENGAME__: JSON.stringify(!!openGameServer),
      __API_ORIGIN__: JSON.stringify(openGameServer),
      __SIGNAL__: JSON.stringify(openGameServer ? openGameServer + "/signal" : process.env.SIGNAL_URL || ""),
      __STUN__: JSON.stringify(openGameServer ? "" : process.env.STUN_URL || ""),
    },
  });
  const font = (name) =>
    data("font/woff2", "node_modules/@fontsource/" + name + "/files/" + name + "-latin-400-normal.woff2");
  const home = (await text("src/home.css")).replace("JERSEY", await font("jersey-10"));
  const styles = (await Promise.all(["src/style.css", "src/action-bar.css", "src/bird-view.css"].map(text)))
    .join("\n")
    .replace("SILK", external ? "/silk.woff2" : await font("silkscreen"));
  const licenses = await Promise.all(
    [
      "LICENSE",
      "node_modules/@fontsource/jersey-10/LICENSE",
      "node_modules/@fontsource/silkscreen/LICENSE",
      "node_modules/uqr/LICENSE",
    ].map(text),
  );
  // The SDK declares Apache-2.0 but omits the standard license text from its package.
  if (openGameServer) licenses.push("@opengamehq/sdk\n" + (await text("node_modules/cf/LICENSE-APACHE")));
  const link = (url, newTab = false) =>
    openGameServer
      ? `href="#" data-external="${url}"`
      : `href="${url}"` + (newTab ? ' target="_blank" rel="noopener noreferrer"' : "");
  const html = (await text("src/index.html"))
    .replace("<!-- SITE_ICON -->", siteIcon)
    .replace("TITLE_LOGO", logo())
    .replace("<!-- MENU_TEMPLATES -->", menuTemplates)
    .replace(/<i data-icon="(\w+)"><\/i>/g, (_, name) => icon(name))
    .replace("ARTICLE_LINK", link(hosted ? "/architecture" : siteOrigin + "/architecture"))
    .replace("MAP_LINK", link(hosted ? "/map" : siteOrigin + "/map"))
    .replace("SOURCE_LINK", link("https://github.com/MrLesk/block-and-horde", true))
    .replace("<!-- SHARE_TAGS -->", () => (openGameServer ? "" : shareTags()))
    .replace("BUNDLE_LICENSES", () => licenses.join("\n").replaceAll("--", "=="));
  return { html, home, styles, scripts: result.outputFiles };
}
// Offline downloads, OpenGame and single-document test fixtures embed every asset.
export async function bundle(options) {
  const { html, home, styles, scripts } = await gameSource(options);
  const css = (home + styles).replace("TITLE_ART", await data("image/png", "assets/last-light.png"));
  return html
    .replace("<!-- GAME_STYLE -->", () => `<style>${css}</style>`)
    .replace(
      "<!-- GAME_SCRIPT -->",
      () => `<script>${scripts[0].text.replaceAll("</script", "<\\/script")}</script>`,
    );
}
// Preview readers can stop before </head> or reject an oversized page outright.
// Keep the full HTML small for everyone, including clients that never run JS.
export async function hostedFiles(options) {
  const { html, home, styles, scripts } = await gameSource({ ...options, hosted: true, external: true });
  // Compile the small launch module separately so its click handler does
  // not depend on the sprite coordinates shared by the two entry points.
  const start = await build({
    absWorkingDir: resolve("src"),
    entryPoints: ["boot.ts"],
    external: ["./main.js", "./menu.js"],
    format: "esm",
    bundle: true,
    minify: true,
    target: "es2022",
    write: false,
    define: { __RANKED__: JSON.stringify(options?.ranked ?? true) },
  });
  const page = html
    .replace(
      "<!-- GAME_STYLE -->",
      `<link rel="stylesheet" href="/home.css">
<link rel="preload" as="image" href="/portrait.avif" media="(aspect-ratio <= 4/5)">
<link rel="preload" as="image" href="/last-light.avif" media="(aspect-ratio > 4/5)">
<link rel="stylesheet" href="/game.css" fetchpriority="low">`,
    )
    .replace("<!-- GAME_SCRIPT -->", () => `<script type="module">${start.outputFiles[0].text}</script>`);
  const css =
    home.replace("TITLE_ART", "/last-light.avif") +
    "@media(max-aspect-ratio:4/5){#cover,.scene{background-image:url(/portrait.avif)}.scene{background-position:54% 21%}}";
  const minify = async (input) => (await transform(input, { loader: "css", minify: true })).code;
  return new Map([
    ["index.html", page],
    ["home.css", await minify(css)],
    ["game.css", await minify(styles)],
    [
      "silk.woff2",
      await readFile("node_modules/@fontsource/silkscreen/files/silkscreen-latin-400-normal.woff2"),
    ],
    ...scripts.map((f) => [basename(f.path), f.text]),
    ["actors.webp", await readFile("assets/actors.webp")],
    ["last-light.avif", await readFile("assets/site/last-light.avif")],
    ["portrait.avif", await readFile("assets/site/portrait.avif")],
  ]);
}
if (import.meta.main && process.argv.includes("--opengame")) {
  // Never mix the website, maps, or a stale export into the OpenGame upload.
  const output = "tmp/opengame";
  await mkdir(output, { recursive: true });
  if ((await readdir(output, { withFileTypes: true })).some((f) => f.name !== "index.html" || !f.isFile()))
    throw Error("Unexpected files in " + output + ". Check the output directory before packaging.");
  await writeFile(output + "/index.html", await bundle({ openGameServer: siteOrigin }));
  console.log("Built OpenGame export in " + output);
} else if (import.meta.main) {
  await mkdir("dist/share", { recursive: true });
  for (const card of cardNames)
    await copyFile("assets/share/" + card + ".jpg", "dist/share/" + card + ".jpg");
  const hosted = process.argv.includes("--hosted");
  if (hosted) {
    await mkdir("dist/article", { recursive: true });
    for (const [name, content] of await articleFiles()) await writeFile("dist/" + name, content);
    await mkdir("dist/atlas", { recursive: true });
    for (const [name, bytes] of await mapFiles()) await writeFile("dist/" + name, bytes);
  } else await copyFile("docs/architecture-article.html", "dist/architecture.html");
  const files = hosted ? await hostedFiles() : new Map([["index.html", await bundle()]]);
  for (const [name, content] of files) await writeFile("dist/" + name, content);
  const size = Math.round(Buffer.byteLength(files.get("index.html")) / 1024);
  console.log(`Built ${hosted ? "hosted" : "standalone"} dist/index.html (${size} KiB)`);
}
