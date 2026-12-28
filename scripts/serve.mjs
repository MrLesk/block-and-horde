import { createServer } from "node:http";
import { attachSignal } from "./signal.mjs";
import { articleFiles, cardNames, hostedFiles } from "./build.mjs";
import { sharePage } from "../src/share.ts";
import { mapFiles } from "./atlas.mjs";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const types = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
};

export async function serve({
  test = false,
  port = Number(process.env.PORT || 5173),
  host = process.env.HOST || "127.0.0.1",
} = {}) {
  let game = await hostedFiles({ test, ranked: false });
  const cards = new Set(cardNames.map((name) => "/share/" + name + ".jpg"));
  let atlas, article;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/architecture/" || url.pathname === "/architecture.html") {
      res.writeHead(307, { Location: "/architecture" + url.search });
      return res.end();
    }
    if (["/map/", "/map.html", "/atlas", "/atlas/index.html"].includes(url.pathname)) {
      res.writeHead(307, { Location: (url.pathname.startsWith("/map") ? "/map" : "/atlas/") + url.search });
      return res.end();
    }
    let content;
    try {
      if (url.pathname === "/map" || url.pathname.startsWith("/atlas/")) {
        atlas ??= mapFiles();
        const key =
          url.pathname === "/map"
            ? "map.html"
            : url.pathname === "/atlas/"
              ? "atlas/index.html"
              : url.pathname.slice(1);
        content = (await atlas).get(key);
      }
      // Re-read the generated article and cards on refresh, even during a long playtest.
      else if (cards.has(url.pathname)) content = await readFile("assets" + url.pathname);
      else if (url.pathname === "/architecture" || url.pathname.startsWith("/article/")) {
        if (url.pathname === "/architecture" || !article) article = articleFiles();
        content = (await article).get(
          url.pathname === "/architecture" ? "architecture.html" : url.pathname.slice(1),
        );
      } else if (test && url.pathname === "/load-peer") content = "<!doctype html><title>Load peers</title>";
      else content = game.get(url.pathname.slice(1) || "index.html") ?? sharePage(url.pathname);
    } catch (error) {
      atlas = article = undefined;
      console.error("Could not read the generated page or share card", error);
      res.writeHead(500);
      return res.end();
    }
    if (!content || !["GET", "HEAD"].includes(req.method)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": types[extname(url.pathname)] ?? "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(content);
  });
  attachSignal(server);
  if (!test) {
    const rebuild = () => {
      // The map also embeds files from src, including its overlay controls.
      atlas = undefined;
      hostedFiles({ ranked: false })
        .then((next) => {
          game = next;
        })
        .catch(console.error);
    };
    const watcher = watch("src", { recursive: true }, rebuild);
    // The exporter writes the coordinates last, after the new pixels are ready.
    const spriteWatcher = watch("assets", (_, file) => {
      if (file === "actors.json") rebuild();
    });
    const artworkWatcher = watch("assets/site", rebuild);
    const mapWatcher = watch("assets/atlas", () => {
      atlas = undefined;
    });
    server.on("close", () => {
      watcher.close();
      spriteWatcher.close();
      artworkWatcher.close();
      mapWatcher.close();
    });
  }
  await new Promise((ok, fail) => server.once("error", fail).listen(port, host, ok));
  return server;
}
if (import.meta.main) {
  const s = await serve();
  console.log("Block & Horde   http://" + s.address().address + ":" + s.address().port);
}
