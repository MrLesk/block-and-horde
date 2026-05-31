# Bevy And Lightyear Runtime Slice

The current production match runtime still uses the Rust/WASM `game-core`
authority and the PixiJS renderer described in `docs/stack.md`. The
`game-bevy` crate is the first Bevy and Lightyear migration artifact in this
repository. It is isolated from production match play so the existing room flow
continues to run while the replacement runtime is built and validated.

## Current Slice

`game-bevy` contains a headless Bevy ECS gameplay loop for the host-owned part
of a match and a browser-loadable WASM bridge for TypeScript integration:

- fixed 60 Hz tick updates
- host-local and guest-controlled player entities
- latest-input application by player id and input sequence
- player movement intent, aim direction, firing state, and last applied input
  sequence in browser snapshots
- zombie pursuit toward active players
- weapon cooldown, firing, projectile spawning, and projectile travel
- reset plus player and zombie removal for lobby roster and restart flows
- Lightyear client and server plugin construction at the app boundary
- generated `wasm-bindgen` browser module under `app/game/bevy-core/generated`
- a TypeScript adapter that maps Bevy snapshots into the existing
  renderer-facing simulation snapshot contract

The slice is intentionally headless. Browser mounting, sprite presentation,
asset loading, audio, lobby handoff, and room restart still belong to the
current production runtime until the Bevy path owns match play. Unsupported
full-game operations remain explicit adapter errors instead of silent fallback
behavior.

## Transport Finding

Lightyear 0.26.4 supports client/server replication, prediction,
interpolation, custom inputs, WebTransport, WebSocket, and raw connection
layers. The current Block & Horde room protocol uses WebRTC DataChannels for
browser-to-browser gameplay traffic.

The existing WebRTC DataChannel pair is not a built-in Lightyear browser IO
layer. Full migration needs one explicit transport decision:

- bridge the existing WebRTC DataChannels into Lightyear through a raw
  connection/custom transport layer, keeping the current room topology; or
- move gameplay traffic to a Lightyear-supported browser transport while
  preserving host-browser gameplay authority and keeping Cloudflare out of
  simulation.

Until that decision is implemented, Cloudflare continues to host the website and
coordinate room signaling only. It does not run gameplay simulation or relay
authoritative match state.

## Validation

Run the Bevy and Lightyear slice with:

```bash
bun run build:game-bevy
bun run check:game-bevy
bun run test:game-bevy
```

Repository validation includes the slice through `bun run test` and
`bun run format:check`.
