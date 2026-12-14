import { fork } from "node:child_process";
let requestId = 0;
export function nativeWorker(url, mode = "shared", network = {}) {
  if (new URL(url).hostname !== "127.0.0.1") throw Error("Native load is loopback-only");
  const proc = fork(new URL("./worker.mjs", import.meta.url), [url, mode, JSON.stringify(network)], {
    execArgv: ["--experimental-strip-types"],
  });
  return {
    close: () => {
      if (proc.connected) proc.disconnect();
    },
    query: (command) =>
      new Promise((resolve, reject) => {
        if (!proc.connected) return reject(Error("Load worker is unavailable"));
        const id = ++requestId;
        const timer = setTimeout(() => {
          cleanup();
          reject(Error("Timed out waiting for " + command.op));
        }, 48000);
        function cleanup() {
          clearTimeout(timer);
          proc.off("message", receive);
          proc.off("exit", exited);
        }
        function exited(code) {
          cleanup();
          reject(Error("Load worker stopped: " + code));
        }
        function receive(reply) {
          if (reply.id !== id) return;
          cleanup();
          if (reply.error) reject(Error(reply.error));
          else resolve(reply.rows);
        }
        proc.on("message", receive);
        proc.on("exit", exited);
        proc.send({ id, ...command });
      }),
  };
}
