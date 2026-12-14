// Optional, entirely local test of the hosted Worker, a relayed guest
// and direct region owners. The game's public signaling service and real
// Cloudflare TURN credentials are never involved.
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { bundle } from "../../scripts/build.mjs";
import { localSignalWorker } from "../signal-worker.mjs";

export async function loopbackRelay() {
  const proc = spawn("go", ["run", "."], {
    cwd: new URL(".", import.meta.url),
    stdio: ["pipe", "pipe", "inherit"],
  });
  const stopped = once(proc, "exit");
  const reader = createInterface({ input: proc.stdout });
  let fixture;
  async function close() {
    proc.stdin.end();
    reader.close();
    if (fixture) await fixture.worker.dispose();
    await stopped.catch(() => {});
  }
  try {
    const first = await Promise.race([
      once(reader, "line"),
      stopped.then(() => {
        throw Error("Local TURN could not start");
      }),
    ]);
    const [address, secret] = first[0].split(" ");
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    assert.ok(secret);
    const html = await bundle({ test: true, hosted: true });
    fixture = await localSignalWorker(true, html);
    const url = (await fixture.worker.ready).origin + "/";
    assert.equal(new URL(url).hostname, "127.0.0.1");
    return {
      url,
      close,
      async install(page, force) {
        if (process.env.REGION_DEBUG)
          page.on("websocket", (ws) =>
            ws.on("framereceived", ({ payload }) => {
              if (payload[0] === "{")
                console.log("room signal", force ? "relayed" : "regular", JSON.parse(payload).type);
            }),
          );
        // Replace the test Worker's fixed service URLs at the browser
        // boundary. Force one guest to have no usable direct candidates.
        await page.addInitScript(
          ({ address, secret, force }) => {
            const Peer = window.RTCPeerConnection;
            window.RTCPeerConnection = class extends Peer {
              constructor(options = {}) {
                const local = (options.iceServers ?? []).map((s) => {
                  const urls = [s.urls].flat();
                  if (urls.every((u) => u.startsWith("stun:"))) return { urls: ["stun:" + address] };
                  if (s.username && s.credential && urls.every((u) => u.startsWith("turn:")))
                    return {
                      urls: ["turn:" + address + "?transport=udp"],
                      username: "regions",
                      credential: secret,
                    };
                  throw Error("Unexpected ICE configuration in the relay test");
                });
                super({
                  ...options,
                  iceServers: local,
                  iceTransportPolicy: force ? "relay" : options.iceTransportPolicy,
                });
              }
            };
          },
          { address, secret, force },
        );
      },
      async inspect(page, expected = 1, shared = false, worker = -1) {
        const result = await page.evaluate(async () => {
          async function path(pc) {
            const stats = await pc.getStats();
            const transport = [...stats.values()].find(
              (s) => s.type === "transport" && s.selectedCandidatePairId,
            );
            const pair =
              stats.get(transport?.selectedCandidatePairId) ??
              [...stats.values()].find(
                (s) => s.type === "candidate-pair" && s.nominated && s.state === "succeeded",
              );
            return stats.get(pair?.localCandidateId)?.candidateType;
          }
          const r = lab.room,
            a = r.regions;
          return {
            room: await path(r.peers.get(1).pc),
            game: a.links.shared ? "room" : await path([...a.links.peers.values()][0].pc),
            detached: !r.socket,
            area: a.runtime.worker,
            connections: a.links.peers.size,
          };
        });
        assert.deepEqual(result, {
          room: "relay",
          game: shared ? "room" : "relay",
          detached: true,
          area: worker,
          connections: shared ? 0 : 1,
        });
        assert.equal(fixture.calls.length, expected, "Only one pair per room term should request a relay");
        console.log(
          shared
            ? "PASS first area reuses the room TURN path, no second allocation or live socket"
            : "PASS guest on TURN for both room and play, detached socket, one credential request per term",
        );
        return { ...result, credentialRequests: fixture.calls.length };
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
