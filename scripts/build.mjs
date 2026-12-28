import { build } from "esbuild";
import { createHash } from "node:crypto";
import { copyFile, readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { origin as siteOrigin, shareTags } from "../src/share.ts";
import { mapFiles } from "./atlas.mjs";
const text = (path) => readFile(path, "utf8");
const data = async (type, path) => "data:" + type + ";base64," + (await readFile(path)).toString("base64");
export async function actorSheet() {
  const bytes = await readFile("assets/actors.webp");
  const { sha256, ...frames } = JSON.parse(await text("assets/actors.json"));
  if (createHash("sha256").update(bytes).digest("hex") !== sha256)
    throw Error("Sprite coordinates and pixels differ. Run npm run sprites:build.");
  return {
    __ACTORS__: JSON.stringify("data:image/webp;base64," + bytes.toString("base64")),
    __FRAMES__: JSON.stringify(frames),
  };
}
export const cardNames = ["home", "invite", "architecture"];
export async function articlePage() {
  // The standalone reading copy links to the public game. On a site, stay on the same origin.
  return (await text("docs/architecture-article.html")).replaceAll(
    '<a href="https://blockandhorde.com/',
    '<a href="/',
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
  openGameServer = "",
  ranked = hosted || !!openGameServer,
} = {}) {
  const result = await build({
    entryPoints: ["src/main.ts"],
    format: "iife",
    bundle: true,
    target: "es2022",
    minify: true,
    write: false,
    define: {
      ...(await actorSheet()),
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
  const styles = (await Promise.all(["src/style.css", "src/action-bar.css", "src/bird-view.css"].map(text)))
    .join("\n")
    .replace(
      "JERSEY",
      await data("font/woff2", "node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2"),
    )
    .replace(
      "SILK",
      await data("font/woff2", "node_modules/@fontsource/silkscreen/files/silkscreen-latin-400-normal.woff2"),
    );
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
    .replace("ARTICLE_LINK", link(hosted ? "/architecture" : siteOrigin + "/architecture"))
    .replace("MAP_LINK", link(hosted ? "/map" : siteOrigin + "/map"))
    .replace("SOURCE_LINK", link("https://github.com/MrLesk/block-and-horde", true))
    .replace("<!-- SHARE_TAGS -->", () => (openGameServer ? "" : shareTags()))
    .replace("BUNDLE_LICENSES", () => licenses.join("\n").replaceAll("--", "=="));
  return { html, styles, script: result.outputFiles[0].text };
}
// Offline downloads, OpenGame and single-document test fixtures embed every asset.
export async function bundle(options) {
  const { html, styles, script } = await gameSource(options);
  const css = styles.replace("TITLE_ART", await data("image/png", "assets/last-light.png"));
  return html
    .replace("<!-- GAME_STYLE -->", () => `<style>${css}</style>`)
    .replace("<!-- GAME_SCRIPT -->", () => `<script>${script.replaceAll("</script", "<\\/script")}</script>`);
}
// Preview readers can stop before </head> or reject an oversized page outright.
// Keep the full HTML small for everyone, including clients that never run JS.
export async function hostedFiles(options) {
  const { html, styles, script } = await gameSource({ ...options, hosted: true });
  const page = html
    .replace(
      "<!-- GAME_STYLE -->",
      '<link rel="stylesheet" href="/game.css">\n<link rel="preload" as="image" href="/last-light.png">',
    )
    .replace("<!-- GAME_SCRIPT -->", '<script src="/game.js"></script>');
  return new Map([
    ["index.html", page],
    ["game.css", styles.replace("TITLE_ART", "/last-light.png")],
    ["game.js", script],
    ["last-light.png", await readFile("assets/last-light.png")],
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
    await writeFile("dist/architecture.html", await articlePage());
    await mkdir("dist/atlas", { recursive: true });
    for (const [name, bytes] of await mapFiles()) await writeFile("dist/" + name, bytes);
  } else await copyFile("docs/architecture-article.html", "dist/architecture.html");
  const files = hosted ? await hostedFiles() : new Map([["index.html", await bundle()]]);
  for (const [name, content] of files) await writeFile("dist/" + name, content);
  const size = Math.round(Buffer.byteLength(files.get("index.html")) / 1024);
  console.log(`Built ${hosted ? "hosted" : "standalone"} dist/index.html (${size} KiB)`);
}
