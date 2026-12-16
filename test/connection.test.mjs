import { test } from "node:test";
import assert from "node:assert/strict";
import { badges, classifyPair, selectedPath } from "../src/connection.ts";

const host = (address) => ({ type: "host", address });
const local = host("machine.local");

test("local and STUN-assisted connections have distinct labels, even with masked names", () => {
  for (const address of [
    "192.168.1.2",
    "10.0.0.1",
    "172.20.1.1",
    "127.0.0.1",
    "fd01::1",
    "fe80::a",
    "peer.local",
  ])
    assert.equal(classifyPair(local, host(address)), "lan");
  assert.equal(classifyPair(local, { type: "srflx" }), "online");
  assert.equal(classifyPair({ type: "prflx", address: "203.0.113.1" }, local), "online");
  assert.equal(classifyPair({ type: "prflx", address: "10.0.0.2" }, local), "lan");
  assert.equal(classifyPair(local, { type: "prflx", address: "redacted-ip.invalid" }), "direct");
  assert.equal(classifyPair({ type: "srflx" }, { type: "relay" }), "relayed");
  assert.equal(classifyPair(local, host("2001:db8::1")), "direct");
  assert.equal(classifyPair(local, host("172.32.0.2")), "direct");
  assert.equal(classifyPair(host(), host()), "direct");
  assert.equal(classifyPair({}, {}), "direct");
});

test("the globe is reserved for TURN, and all direct routes use the network icon", () => {
  assert.notEqual(badges.relayed.shape, badges.lan.shape);
  assert.equal(badges.online.shape, badges.lan.shape);
  assert.equal(badges.direct.shape, badges.lan.shape);
  assert.equal(new Set(Object.values(badges).map((b) => b.color)).size, 4);
});

test("only the chosen pair determines the marker, with a fallback for older browsers", () => {
  const report = new Map([
    ["transport", { type: "transport", selectedCandidatePairId: "selected" }],
    [
      "other",
      {
        type: "candidate-pair",
        state: "succeeded",
        nominated: true,
        localCandidateId: "a",
        remoteCandidateId: "b",
      },
    ],
    [
      "selected",
      { type: "candidate-pair", localCandidateId: "a", remoteCandidateId: "c", currentRoundTripTime: 0.001 },
    ],
    ["a", { candidateType: "host", address: "machine.local" }],
    ["b", { candidateType: "host", address: "peer.local" }],
    ["c", { candidateType: "srflx" }],
  ]);
  assert.deepEqual(selectedPath({}, report), { path: "online", ms: 1 });
  report.delete("transport");
  assert.equal(selectedPath({}, report).path, "lan");
  const iceTransport = { getSelectedCandidatePair: () => ({ local, remote: host("second.local") }) };
  assert.equal(selectedPath({ sctp: { transport: { iceTransport } } }).path, "lan");
  assert.equal(selectedPath({}).path, "direct");
});

test("fallback skips only a provably empty direct route exchange", async () => {
  const { directWait } = await import("../src/connection.ts");
  const empty = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
  assert.equal(directWait(false, empty), 0);
  assert.equal(directWait(true, empty), 2000);
  assert.equal(directWait(false, empty + "a=candidate:1 1 udp 1000 192.168.1.1 5353 typ host\r\n"), 2000);
  assert.equal(directWait(undefined, empty), 2000);
  assert.equal(directWait(false), 2000);
});
