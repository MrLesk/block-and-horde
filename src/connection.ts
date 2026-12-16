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

// 11 × 11 pixel art shared by the canvas and the player lists. The shape
// distinguishes a TURN relay from a direct link, even without colour.
const network =
  "M3 0h5v4H3zM4 1v2h3V1zM5 4h1v1h3v2H8V6H3v1H2V5h3z" + "M0 7h5v4H0zM1 8v2h3V8zM6 7h5v4H6zM7 8v2h3V8z";
const globe =
  "M3 0h5v1h1v1h1v1h1v5H10v1H9v1H8v1H3V10H2V9H1V8H0V3h1V2h1V1h1z" +
  "M3 1v1H2v1H1v5h1v1h1v1h5V9h1V8h1V3H9V2H8V1z" +
  "M1 5h9v1H1zM3 2h1v7H3zM7 2h1v7H7zM4 1h1v1H4zM6 1h1v1H6zM4 9h1v1H4zM6 9h1v1H6z";
export const badges = {
  lan: { label: "LAN", color: "#64ffa7", shape: network },
  online: { label: "Online", color: "#70d7ff", shape: network },
  relayed: { label: "Relayed", color: "#dfafff", shape: globe },
  direct: { label: "Direct", color: "#ded6e0", shape: network },
} as const;
export type Badge = (typeof badges)[Path];

export function badgeIcon(badge: Badge) {
  return `<svg class="route-icon" viewBox="-1 -1 13 13" aria-hidden="true"><path fill="${badge.color}" d="${badge.shape}"/></svg>`;
}

// Offers and answers bundle every advertised candidate. With no candidate
// from either side there is no route to test. One side alone can still
// discover a peer-reflexive route, so preserve the entire direct window.
export function directWait(offerHasRoute: boolean | undefined, answer?: string) {
  return offerHasRoute === false && answer && !answer.includes("a=candidate:") ? 0 : 2000;
}
