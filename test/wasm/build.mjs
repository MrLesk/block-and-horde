// Deliberately separate from npm run build. A production build needs no Rust.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

export async function buildCore() {
  const cwd = fileURLToPath(new URL("../../game-core/", import.meta.url));
  const target = "wasm32-unknown-unknown";
  execFileSync(
    "cargo",
    [
      "rustc",
      "--release",
      "--locked",
      "--offline",
      "--target",
      target,
      "--target-dir",
      "target",
      "--",
      "-C",
      "link-arg=-zstack-size=65536",
    ],
    { cwd, stdio: "inherit" },
  );
  const wasm = await readFile(cwd + "target/" + target + "/release/horde_bench.wasm");
  const module = await WebAssembly.compile(wasm);
  const bytes = new WebAssembly.Instance(module, { game: { commit() {} } }).exports.memory.buffer.byteLength;
  const info = {
    rust: execFileSync("rustc", ["--version"], { cwd, encoding: "utf8" }).trim(),
    target,
    bytes: wasm.length,
    gzip: gzipSync(wasm).length,
    memoryPerArea: bytes,
    sha256: createHash("sha256").update(wasm).digest("hex"),
  };
  return { wasm, module, info };
}
