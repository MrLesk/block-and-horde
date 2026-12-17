import { createServer } from "node:http";
import { attachSignal } from "./signal.mjs";
import { articlePage, bundle, cardNames } from "./build.mjs";
import { invitePage } from "../src/share.ts";
import { mapFiles } from "./atlas.mjs";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
export async function serve({
  test = false,
  port = Number(process.env.PORT || 5173),
  host = process.env.HOST || "127.0.0.1",
} = {}) {
  let page = await bundle({ test, hosted: true, ranked: false });
  const cards = new Set(cardNames.map((name) => "/share/" + name + ".jpg"));
  let atlas;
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
    if (url.pathname === "/map" || url.pathname.startsWith("/atlas/")) {
      try {
        atlas ??= mapFiles();
        const key =
          url.pathname === "/map"
            ? "map.html"
            : url.pathname === "/atlas/"
              ? "atlas/index.html"
              : url.pathname.slice(1);
        const file = (await atlas).get(key);
        if (!file || !["HEAD", "GET"].includes(req.method)) {
          res.writeHead(404);
          return res.end();
        }
        const type = key.endsWith("png")
          ? "image/png"
          : key.endsWith(".js")
            ? "text/javascript"
            : "text/html; charset=utf-8";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
        return res.end(file);
      } catch (error) {
        atlas = undefined;
        console.error("Could not build the architecture map", error);
        res.writeHead(500);
        return res.end();
      }
    }
    const card = cards.has(url.pathname);
    let content;
    try {
      // Re-read the generated article and cards on refresh, even during a long playtest.
      if (card) content = await readFile("assets" + url.pathname);
      else if (url.pathname === "/architecture") content = await articlePage();
      else if (test && url.pathname === "/load-peer") content = "<!doctype html><title>Load peers</title>";
      else content = ["/", "/index.html"].includes(url.pathname) ? page : invitePage(url.pathname);
    } catch (error) {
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
      "Content-Type": card ? "image/jpeg" : "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(content);
  });
  attachSignal(server);
  if (!test) {
    const rebuild = () => {
      // The map also embeds files from src, including its overlay controls.
      atlas = undefined;
      bundle({ hosted: true, ranked: false })
        .then((next) => {
          page = next;
        })
        .catch(console.error);
    };
    const watcher = watch("src", { recursive: true }, rebuild);
    // The exporter writes the coordinates last, after the new pixels are ready.
    const spriteWatcher = watch("assets", (_, file) => {
      if (file === "actors.json") rebuild();
    });
    const mapWatcher = watch("assets/atlas", () => {
      atlas = undefined;
    });
    server.on("close", () => {
      watcher.close();
      spriteWatcher.close();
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
