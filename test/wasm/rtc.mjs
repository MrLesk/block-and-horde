// Optional local WebRTC test. The browser test bundle exposes the room to
// Playwright. Install before start on each room, including grouped guests.
// Replacements get fresh WASM memory through the same construction path.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { buildCore } from "./build.mjs";

export async function makeInstaller(mode) {
  assert.ok(mode === "paths" || mode === "horde", "Unknown Rust test mode");
  const { wasm, info } = await buildCore();
  const { outputFiles } = await build({
    entryPoints: ["test/wasm/adapter.mjs"],
    bundle: true,
    format: "iife",
    write: false,
    minify: true,
    target: "es2022",
    globalName: "simulationTest",
  });
  const tabs = [];
  return {
    async install(page) {
      assert.equal(new URL(page.url()).hostname, "127.0.0.1");
      await page.addScriptTag({ content: outputFiles[0].text });
      await page.evaluate(
        async ({ mode, bytes }) => {
          const module = await WebAssembly.compile(Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)));
          const participants = window.peers ?? [window.lab];
          const installed = new WeakSet();
          for (const { room } of participants) {
            const s = room.regions;
            // A mid-wave join may already have a viewer. It can later take
            // over an area via create(), but must never have run one here.
            if (s.runtime?.sector || s.locked?.sector) throw Error("Install WASM before creating the area");
            const create = s.create.bind(s);
            s.create = (...args) => {
              const runtime = create(...args);
              if (runtime.sector) {
                window.simulationTest.attach(runtime.sector, mode, module);
                installed.add(runtime);
              }
              return runtime;
            };
          }
          window.testOwners = () =>
            participants.flatMap(({ room }) => {
              const rt = room.regions.runtime;
              return rt?.sector && installed.has(rt) && rt.stats.steps > 0 ? [rt.id] : [];
            });
        },
        { mode, bytes: wasm.toString("base64") },
      );
      tabs.push(page);
    },
    async verify(workers) {
      const ids = (
        await Promise.all(tabs.filter((p) => !p.isClosed()).map((p) => p.evaluate(() => window.testOwners())))
      ).flat();
      assert.deepEqual(new Set(ids), new Set(workers.map((p) => p.id)), "Every active owner must use WASM");
      console.log("PASS Rust", mode, "on all", ids.length, "area owners");
      return { mode, info, owners: ids };
    },
  };
}
