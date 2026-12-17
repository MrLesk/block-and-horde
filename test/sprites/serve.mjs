import { createServer } from "node:http";

// Serve only this self-contained test, even when testing a phone on the LAN.
export function previewServer(html) {
  return createServer((req, res) => {
    if (req.url !== "/" || !["GET", "HEAD"].includes(req.method)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    });
    res.end(html);
  });
}
