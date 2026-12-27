// One coordinator, one level of helpers. Keep both signaling services and
// the browser on the same connection budget, including pending invitations.
export const DIRECT_LINKS = 100;
export const CHILDREN = 16;
export const MAX_PLAYERS = 1 + DIRECT_LINKS * (1 + CHILDREN);
export const MAX_RESTARTS = 3;
export const SETUP_TIMEOUT = 32_000;

// A coordinator renews its right to order updates through a fixed WebSocket
// echo. Only the coordinator sends this. No game data travels with it.
export const PULSE = '{"type":"pulse"}';
export const ECHO = '{"type":"alive"}';
export const PULSE_INTERVAL = 2000;
export const LEASE_MS = 7500;
// Give the old browser time to stop even if it missed the close event.
export const FENCE_MS = LEASE_MS + 1000;
// After a timeout the former host needs time to see the prompt and
// reconnect as a guest. Hosting rights still expire at the usual time.
export const HOST_REJOIN_MS = 120_000;
export const VOTE_MS = 2800;
// Allow near-simultaneous votes to corroborate a checkpoint before taking
// the fastest majority. All ballots arriving earlier still settle immediately.
export const BALLOT_WINDOW = 180;
export const HISTORY_STEPS = 12;
