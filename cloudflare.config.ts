import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "block-and-horde",
    compatibilityDate: "2026-12-01",
    entrypoint,
    domains: ["blockandhorde.com", "www.blockandhorde.com"],
    workersDev: true,
    previewUrls: false,
    exports: { SignalRoom: exports.durableObject({ storage: "sqlite" }) },
    env: {
      OPENGAME_ORIGIN: bindings.text("https://xjvthu55m78e.opengamesandbox.com"),
      SCORES: bindings.d1({ name: "block-and-horde-scores" }),
      SCORE_LIMIT: bindings.rateLimit({ namespace: "784362", simple: { limit: 24, period: 60 } }),
      ROOM_LIMIT: bindings.rateLimit({ namespace: "784361", simple: { limit: 48, period: 60 } }),
    },
  },
});
