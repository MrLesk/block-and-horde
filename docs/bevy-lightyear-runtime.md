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
- Bevy-owned player health, alive/down status, and contact knockback state
- weapon cooldown, firing, stable projectile identity, projectile travel, and
  pistol projectile hits against active zombies
- reset plus player and zombie removal for lobby roster and restart flows
- arena object registration, snapshot, inspection, removal, and reset
  through Bevy-owned ECS entities
- solid arena object collision for player movement, zombie movement, and
  projectile travel in the headless Bevy loop
- wave 1 spawning from Bevy-owned entrance arena objects, including spawn
  warning state and activation into moving zombies
- Bevy-owned zombie health, knockback, defeat state, enemy defeat count, and
  score updates for pistol projectile defeats
- active zombie contact attacks against alive players, including contact
  cooldowns, damage, knockback, and downing
- Lightyear client and server plugin construction at the app boundary
- Lightyear gameplay input and snapshot channels registered for raw-link
  client/server messaging
- browser-side Bevy Lightyear gameplay sessions that bind raw links to
  DataChannel-compatible transports for guest input and host snapshots
- room peer sessions can opt into the Bevy Lightyear gameplay transport while
  preserving the current JSON snapshot renderer feed
- generated `wasm-bindgen` browser module under `app/game/bevy-core/generated`
- a TypeScript adapter that maps Bevy snapshots into the existing
  renderer-facing simulation snapshot contract

The slice is intentionally headless. Browser mounting, sprite presentation,
asset loading, audio, lobby handoff, and room restart still belong to the
current production runtime until the Bevy path owns match play. Arena objects
are Bevy-owned in this slice and solid arena objects constrain actors and
projectiles in the Bevy tick. Entrance objects now start the first horde wave
and spawn warning-state zombies that become active after the warning duration.
The TypeScript adapter accumulates render-frame elapsed time into fixed 60 Hz
ticks using the same timing model as the current game core, so sub-frame display
updates still carry forward into host-owned Bevy motion. Pistol projectiles now
carry stable ids and combat fields in snapshots, damage active zombies along
the traveled segment, and update Bevy-owned enemy defeat count, score, and wave
defeated count when a zombie is defeated. Active zombies also apply Bevy-owned
contact attacks against alive players, and downed players stop moving, firing,
and attracting enemy targets in the Bevy slice. Breakable damage, pickups, wave
clearing, non-pistol weapons, revives, match failure, later-wave enemy mixes,
and full match rules are not complete yet. Unsupported full-game operations
remain explicit adapter errors instead of silent fallback behavior.

The online room host can now receive an injected simulation factory. Tests use
that boundary to run the existing host and guest room lifecycle against the
Bevy-backed simulation adapter: lobby join, input selection, match start, guest
input, host stepping, guest snapshot receipt, restart to lobby, and guest
removal. The default room path still creates the current `game-core` WASM
simulation unless an explicit factory is supplied.

## Transport Model

Lightyear 0.26.4 supports client/server replication, prediction,
interpolation, custom inputs, WebTransport, WebSocket, and raw connection
layers. The current Block & Horde room protocol uses WebRTC DataChannels for
browser-to-browser gameplay traffic.

The selected migration path keeps the existing WebRTC room topology and feeds
DataChannel byte payloads into Lightyear raw links:

- host browsers create raw server links and one raw peer link for each remote
  browser peer
- guest browsers create raw client links for their connection to the host
- JavaScript pushes inbound DataChannel bytes into the matching Lightyear link
- JavaScript drains outbound Lightyear link bytes and sends them over the
  existing DataChannel

The WASM bridge exposes raw-link creation, inbound packet push, outbound packet
drain, and link status methods for this transport work. Production room
networking still uses the current multiplayer session until the room integration
switch is explicit. Cloudflare continues to host the website and coordinate room
signaling only. It does not run gameplay simulation or relay authoritative match
state.

The browser bridge can now bind a raw Lightyear link id to a binary
DataChannel-like transport. Inbound `ArrayBuffer`, typed-array, and `Blob`
messages become raw link packets, and outbound raw link packets are drained and
sent as binary DataChannel payloads while the channel is open. This is the
transport adapter for the Lightyear path; the existing JSON room session remains
the production protocol until the gameplay session switch is explicit.

The raw-link slice also carries Bevy gameplay messages through Lightyear:

- guests send `PlayerInput` over a client-to-server gameplay input channel
- the host drains those inputs into the Bevy pending-input queue before player
  input is applied
- the host publishes `GameplaySnapshot` over a server-to-client gameplay
  snapshot channel after each Bevy tick
- browser-side host and guest session helpers bind those Lightyear links to
  DataChannel-compatible transports and expose input, stepping, flushing, and
  snapshot draining for the future room-session switch

The production room session still sends JSON `guest.input` and `host.snapshot`
messages. The typed Lightyear gameplay messages are active in the Bevy raw-link
slice. Room peer sessions can now attach that transport during the existing
lobby, match start, input, and host-step lifecycle: guest input can travel over
Lightyear into the host-owned Bevy world, and host-authored Bevy snapshots are
flushed back over the state DataChannel. JSON `host.snapshot` messages still
feed the current guest renderer until the explicit replication and render
switch maps Bevy snapshots directly into guest presentation state.

Online guests render host-authored snapshots through a presentation-only
interpolation pass. Remote players, enemies, projectiles, and arena objects are
drawn between the previous and current host snapshots, then the current guest's
fighter receives local presentation prediction from unacknowledged inputs. This
smooths movement without changing host authority and applies to both the current
JSON session and the Bevy snapshots that enter the same renderer-facing shape.

## Validation

Run the Bevy and Lightyear slice with:

```bash
bun run build:game-bevy
bun run check:game-bevy
bun run test:game-bevy
bunx vitest run tests/game-bevy-lightyear-transport.test.ts
```

Repository validation includes the slice through `bun run test` and
`bun run format:check`.
