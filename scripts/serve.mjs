import { createServer } from "node:http";
import { attachSignal } from "./signal.mjs";
import { articlePage, bundle, cardNames } from "./build.mjs";
import { invitePage } from "../src/share.ts";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
export async function serve({
  test = false,
  port = Number(process.env.PORT || 5173),
  host = process.env.HOST || "127.0.0.1",
} = {}) {
  let page = await bundle({ test, hosted: true });
  const cards = new Map();
  for (const name of cardNames) {
    const path = "/share/" + name + ".jpg";
    cards.set(path, await readFile("assets" + path));
  }
  const article = await articlePage();
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/architecture/" || url.pathname === "/architecture.html") {
      res.writeHead(307, { Location: "/architecture" + url.search });
      return res.end();
    }
    const card = cards.get(url.pathname);
    const content =
      test && url.pathname === "/load-peer"
        ? "<!doctype html><title>Load peers</title>"
        : url.pathname === "/architecture"
          ? article
          : (card ?? (["/", "/index.html"].includes(url.pathname) ? page : invitePage(url.pathname)));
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
    const watcher = watch("src", () =>
      bundle({ hosted: true })
        .then((next) => {
          page = next;
        })
        .catch(console.error),
    );
    server.on("close", () => watcher.close());
  }
  await new Promise((ok, fail) => server.once("error", fail).listen(port, host, ok));
  return server;
}
if (import.meta.main) {
  const s = await serve();
  console.log("Block & Horde   http://" + s.address().address + ":" + s.address().port);
}
