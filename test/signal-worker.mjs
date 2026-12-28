import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { Miniflare } from "miniflare";

// Run the same room Worker as the public site. External relay requests only
// reach the test stub, and are disabled by default.
export async function localSignalWorker(turn = false, html, { gameOrigin, assets } = {}) {
  const script = await build({
    entryPoints: ["worker/index.ts"],
    bundle: true,
    format: "esm",
    external: ["cloudflare:workers"],
    write: false,
  });
  // Give the browser a real same-origin document. A page fulfilled by
  // Playwright may lack the address space of the loopback web server.
  const modules = { "index.js": { type: "esm", contents: script.outputFiles[0].text } };
  if (html)
    modules["site.js"] = {
      type: "esm",
      contents: `import app from "./index.js";
      export { SignalRoom } from "./index.js";
      export default { fetch(request, env, ctx) {
        if (new URL(request.url).pathname === "/") {
          return new Response(${JSON.stringify(html)}, { headers: { "content-type": "text/html; charset=utf-8" } });
        }
        return app.fetch(request, env, ctx);
      } };`,
    };
  const calls = [];
  const worker = new Miniflare({
    cf: false,
    workers: [
      {
        config: {
          name: "block-and-horde-test",
          compatibilityDate: "2026-12-01",
          ...(assets ? { assets: { directory: assets, hasUserWorker: true } } : {}),
          manifest: {
            mainModule: html ? "site.js" : "index.js",
            modules,
          },
          exports: { SignalRoom: { type: "durable-object", storage: "sqlite" } },
          env: {
            ...(gameOrigin ? { OPENGAME_ORIGIN: { type: "text", value: gameOrigin } } : {}),
            ...(turn
              ? {
                  TURN_KEY_API_TOKEN: { type: "json", value: "private-token" },
                  TURN_KEY_ID: { type: "json", value: "test-id" },
                }
              : {}),
            SCORES: { type: "d1", name: "test-scores" },
            SCORE_LIMIT: { type: "rate-limit", namespace: "784362", simple: { limit: 24, period: 60 } },
            ROOM_LIMIT: { type: "rate-limit", namespace: "784361", simple: { limit: 48, period: 60 } },
          },
        },
        dev: {
          outboundService: {
            type: "fetcher",
            handler: async (req) => {
              calls.push({ url: req.url, auth: req.headers.get("Authorization"), body: await req.json() });
              if (turn === true)
                return Response.json(
                  {
                    iceServers: [
                      { urls: ["stun:stun.cloudflare.com:3478"] },
                      {
                        urls: [
                          "turn:turn.cloudflare.com:3478?transport=udp",
                          "turn:turn.cloudflare.com:53?transport=udp",
                          "turn:unrelated.example:443",
                        ],
                        username: "short",
                        credential: calls.length > 1 ? "separate" : "temporary",
                      },
                    ],
                  },
                  { status: 201 },
                );
              return new Response(null, { status: 403 });
            },
          },
        },
      },
    ],
  });
  if (html || assets) await scoreDatabase(worker);
  return { worker, calls };
}

export async function scoreDatabase(worker) {
  const db = await worker.getD1Database("SCORES");
  const sql = await readFile(new URL("../migrations/0001_leaderboard.sql", import.meta.url), "utf8");
  await db.exec(
    sql
      .replace(/--[^\n]*/g, "")
      .replace(/\s+/g, " ")
      .replaceAll("; ", ";\n")
      .trim(),
  );
  return db;
}
