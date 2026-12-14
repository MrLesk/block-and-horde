// Entry for the native Bun experiment only. A literal .wasm import is
// essential here. Runtime-generated modules are interpreted by Bun AOT.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import wasmFile from "../../game-core/target/wasm32-unknown-unknown/release/horde_bench.wasm" with { type: "file" };
import { measure } from "./workloads.mjs";

const { mode, names, samples, warmups, directory } = JSON.parse(process.argv[2]);
const bytes = readFileSync(wasmFile);
const digest = createHash("sha256").update(bytes).digest("hex");
const module = mode === "ts" ? null : new WebAssembly.Module(bytes);
const results = {};
for (const name of names) {
  const tape =
    name === "routes" || name === "horde"
      ? null
      : JSON.parse(readFileSync(directory + "/" + name + ".json", "utf8"));
  results[name] = measure(name, mode, module, warmups, samples, tape);
}
console.log(JSON.stringify({ version: Bun.version, revision: Bun.revision, digest, results }));
