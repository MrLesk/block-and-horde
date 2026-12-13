import { build } from "esbuild";
import { copyFile, readFile, mkdir, writeFile } from "node:fs/promises";
import { shareTags } from "../src/share.ts";
const text = (path) => readFile(path, "utf8");
const data = async (type, path) => "data:" + type + ";base64," + (await readFile(path)).toString("base64");
export const cardNames = ["home", "invite", "architecture"];
export async function articlePage() {
  // The standalone reading copy links to the public game. On a site, stay on the same origin.
  return (await text("docs/architecture-article.html")).replaceAll(
    'href="https://blockandhorde.com/"',
    'href="/"',
  );
}
export async function bundle({ test = false, hosted = false } = {}) {
  const result = await build({
    entryPoints: ["src/main.ts"],
    format: "iife",
    bundle: true,
    target: "es2022",
    minify: true,
    write: false,
    define: {
      __TEST__: JSON.stringify(test),
      __HOSTED__: JSON.stringify(hosted),
      __SIGNAL__: JSON.stringify(process.env.SIGNAL_URL || ""),
      __STUN__: JSON.stringify(process.env.STUN_URL || ""),
    },
  });
  const styles = (await text("src/style.css"))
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
    ["@fontsource/jersey-10", "@fontsource/silkscreen", "uqr"].map((name) =>
      text("node_modules/" + name + "/LICENSE"),
    ),
  );
  const script = result.outputFiles[0].text.replaceAll("</script", "<\\/script");
  return (await text("src/index.html"))
    .replace("ARTICLE_URL", hosted ? "/architecture" : "https://blockandhorde.com/architecture")
    .replace("<!-- SHARE_TAGS -->", () => shareTags())
    .replace("/* STYLE */", () => styles)
    .replace("/* SCRIPT */", () => script)
    .replace("BUNDLE_LICENSES", () => licenses.join("\n").replaceAll("--", "=="));
}
if (import.meta.main) {
  await mkdir("dist/share", { recursive: true });
  for (const card of cardNames) await copyFile("assets/share/" + card + ".jpg", "dist/share/" + card + ".jpg");
  const hosted = process.argv.includes("--hosted");
  if (hosted) await writeFile("dist/architecture.html", await articlePage());
  else await copyFile("docs/architecture-article.html", "dist/architecture.html");
  const html = await bundle({ hosted });
  await writeFile("dist/index.html", html);
  console.log("Built standalone dist/index.html (" + Math.round(html.length / 1024) + " KiB)");
}
