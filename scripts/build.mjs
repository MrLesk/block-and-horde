import { build } from "esbuild";
import { createHash } from "node:crypto";
import { copyFile, readFile, mkdir, writeFile } from "node:fs/promises";
import { shareTags } from "../src/share.ts";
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
// A separately compiled worker, embedded in the same standalone HTML.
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
export async function bundle({ test = false, hosted = false, ranked = hosted } = {}) {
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
      __SIGNAL__: JSON.stringify(process.env.SIGNAL_URL || ""),
      __STUN__: JSON.stringify(process.env.STUN_URL || ""),
    },
  });
  const styles = ((await text("src/style.css")) + "\n" + (await text("src/action-bar.css")))
    .replace("TITLE_ART", await data("image/png", "assets/last-light.png"))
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
  const script = result.outputFiles[0].text.replaceAll("</script", "<\\/script");
  return (await text("src/index.html"))
    .replace("ARTICLE_URL", hosted ? "/architecture" : "https://blockandhorde.com/architecture")
    .replace("MAP_URL", hosted ? "/map" : "https://blockandhorde.com/map")
    .replace("<!-- SHARE_TAGS -->", () => shareTags())
    .replace("/* STYLE */", () => styles)
    .replace("/* SCRIPT */", () => script)
    .replace("BUNDLE_LICENSES", () => licenses.join("\n").replaceAll("--", "=="));
}
if (import.meta.main) {
  await mkdir("dist/share", { recursive: true });
  for (const card of cardNames)
    await copyFile("assets/share/" + card + ".jpg", "dist/share/" + card + ".jpg");
  const hosted = process.argv.includes("--hosted");
  if (hosted) {
    await writeFile("dist/architecture.html", await articlePage());
    await mkdir("dist/atlas", { recursive: true });
    for (const [name, bytes] of await mapFiles()) await writeFile("dist/" + name, bytes);
  } else await copyFile("docs/architecture-article.html", "dist/architecture.html");
  const html = await bundle({ hosted });
  await writeFile("dist/index.html", html);
  console.log("Built standalone dist/index.html (" + Math.round(html.length / 1024) + " KiB)");
}
