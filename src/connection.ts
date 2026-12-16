// Only the label travels to other players. Addresses stay in the local browser.
export type Path = "lan" | "online" | "relayed" | "direct";

// An explicit departure is sent on the room channel. Stop consuming game
// packets immediately, but allow that notice to reach the other browsers
// before closing their connections. WebKit can otherwise report an async
// send error on a channel which still appears open at the other end.
export function closeAfterLeave(pc: RTCPeerConnection, channel?: RTCDataChannel) {
  if (channel?.readyState !== "open") return pc.close();
  const timer = window.setTimeout(() => pc.close(), 350);
  channel.onmessage = channel.onerror = null;
  channel.onclose = () => {
    clearTimeout(timer);
    pc.close();
  };
}

export const isPath = (value: unknown): value is Path =>
  typeof value === "string" && Object.hasOwn(badges, value);

type Endpoint = { type?: string | null; address?: string | null };

function localAddress(address?: string | null) {
  if (!address) return false;
  return /\.local\.?$|^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(
    address,
  );
}

// Use the pair carrying the game, never the list of available STUN servers or ping.
// Public IPv6 addresses can also be host candidates. A host pair alone isn't proof of LAN.
export function classifyPair(local: Endpoint, remote: Endpoint): Path {
  const types = [local.type, remote.type];
  if (types.includes("relay")) return "relayed";
  if (types.includes("srflx")) return "online";
  if (
    types.every((t) => t === "host" || t === "prflx") &&
    localAddress(local.address) &&
    localAddress(remote.address)
  )
    return "lan";
  // WebKit can mask a local peer as a peer-reflexive address ending in .invalid.
  // Leave this uncertain so the other browser can supply its view of the link.
  if ([local, remote].some((c) => c.type === "prflx" && c.address && !c.address.endsWith(".invalid")))
    return "online";
  return "direct";
}

export function selectedPath(pc: RTCPeerConnection, report?: RTCStatsReport) {
  // Stats often omit addresses while the transport exposes masked .local names.
  const selected = pc.sctp?.transport?.iceTransport?.getSelectedCandidatePair?.();
  const stats = report ? Array.from(report.values()) : [];
  const transport = stats.find((s) => s.type === "transport" && s.selectedCandidatePairId);
  const pair = transport
    ? report?.get(transport.selectedCandidatePairId)
    : stats.find((s) => s.type === "candidate-pair" && s.nominated && s.state === "succeeded");
  function endpoint(candidate: RTCIceCandidate | undefined, id: string | undefined): Endpoint {
    const info = id && report?.get(id);
    return {
      type: candidate?.type ?? info?.candidateType,
      address: candidate?.address || info?.address || info?.ip,
    };
  }
  const path = classifyPair(
    endpoint(selected?.local, pair?.localCandidateId),
    endpoint(selected?.remote, pair?.remoteCandidateId),
  );
  const rtt = pair?.currentRoundTripTime;
  return { path, ms: Number.isFinite(rtt) ? Math.round(1000 * rtt) : undefined };
}

// Pixel silhouettes shared by the floating player markers and the team list.
export const badges = {
  lan: {
    label: "LAN",
    color: "#64ffa7",
    shape: "M3 0h1v1h1v1h1v1h1v1H6v1H5v1H4v1H3V6H2V5H1V4H0V3h1V2h1V1h1z",
  },
  online: { label: "Online", color: "#70d7ff", shape: "M0 1h7v2H6v1H5v1H4v1H3V5H2V4H1V3H0z" },
  relayed: { label: "Relayed", color: "#dfafff", shape: "M0 0h7v7H0z" },
  direct: { label: "Direct", color: "#ded6e0", shape: "M0 2h7v3H0z" },
} as const;

// Offers and answers bundle every advertised candidate. With no candidate
// from either side there is no route to test. One side alone can still
// discover a peer-reflexive route, so preserve the entire direct window.
export function directWait(offerHasRoute: boolean | undefined, answer?: string) {
  return offerHasRoute === false && answer && !answer.includes("a=candidate:") ? 0 : 2000;
}
