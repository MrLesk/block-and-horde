# Block & Horde Stack

## Product Shape

Block & Horde is a browser-first cooperative arena game about surviving
escalating hordes with weapons and improvised defenses. The downloaded browser
client contains the complete playable game. After the client bundle and game
assets are available locally, a player can start and play a local room without
Cloudflare or any network service.

Online and LAN play use the same browser-to-browser room model. A player browser
hosts the authoritative match for connected peers, and guests send inputs to
that host browser. Block & Horde does not use an authoritative backend gameplay
server.

## Application Platform

- Nuxt 4
- Vue 3
- TypeScript
- Rust compiled to WebAssembly for browser gameplay runtimes
- Bevy for browser gameplay and game-scene presentation
- Lightyear raw links for browser-created online room networking
- Tailwind CSS 4 latest
- Bun for package management and local scripts
- Cloudflare Workers for hosting

Nuxt owns the public website, lobby UI, invite links, game route, browser shell,
input capture, browser mounting, cleanup, and HTTP/WebSocket signaling
endpoints. The game client runs inside a client-only Nuxt view. Nuxt and
TypeScript do not own gameplay simulation, gameplay-relevant physics, or
game-scene presentation authority.

Local development uses `bun run dev`. That command exposes the app through a
local Wrangler Worker with the room Durable Object binding while Nuxt runs
behind it with HMR.

The Rust/WASM gameplay runtimes are part of the client bundle. TypeScript loads
them in the browser and talks to them through explicit authority bridges.

## Rendering

- Bevy browser presentation
- 2D top-down sprite rendering from Bevy-owned simulation snapshots and gameplay
  events
- Asset-backed actors, props, projectiles, world markers, particles, and
  transient effects
- Renderer-owned batching, object pooling, culling, particles, camera shake,
  interpolation, resize handling, and screen/world-space polish

Bevy is the canonical game-scene runtime and presentation owner. It presents
host-authored simulation snapshots and gameplay events as
top-down sprites, markers, particles, and transient effects. The arena floor is
rendered as a deterministic presentation tile grid from committed terrain
variants.
The active Rust/WASM authority owns gameplay positions, aim and facing vectors,
physics/collision, damage, pickup collection, waves, and match state.

Rendering reads simulation snapshots and gameplay events as data. Presentation
entities, camera transforms, interpolation buffers, material state, sorting,
culling, transient effects, and resize state belong to the renderer and do not
mutate authoritative simulation state. Orientation, scale, tint, screen-space
markers, terrain variation, particles, and visual effects are presentation only
and do not change gameplay physics bodies or gameplay state.

The renderer uses explicit presentation budgets for dense rooms. Players,
zombies, projectiles, pickups, breakables, and transient effects are selected
from the current camera and entity data, then rendered at the richest useful
quality tier that fits the scene. Near and on-screen actors keep full sprite
presentation. Distant overflow zombies use lightweight particle presentation,
offscreen entities outside deterministic margins are culled, and stale display
objects are returned to renderer-owned pools for reuse. These budgets never
remove an entity from the authoritative snapshot and never feed gameplay
decisions back into the simulation, protocol, or Vue state.

### Rendering And Audio Helper Libraries

The canonical game scene renderer is Bevy. Extra rendering ecosystem libraries
are allowed only when they remove concrete presentation complexity.

- Bevy sprite, camera, asset, UI, and scheduling systems are the default
  implementation surface for actors, props, pickups, projectiles, world markers,
  and transient effects.
- Native WebAudio `AudioBuffer` playback is the current implementation for
  short committed WAV gameplay cues, bridged from browser user gestures where
  needed.
- Imported animation or post-processing libraries are not part of the supported
  stack unless a concrete game-scene requirement needs them.

Helper libraries must remain presentation-only. They cannot own gameplay state,
physics, collision, damage, input, wave rules, or multiplayer authority.

## Physics

- Rust/WASM gameplay-owned collision and physics
- Fixed-step gameplay physics
- Gameplay-relevant physics owned by the active game authority

Local Quick Play and browser-created online rooms run host-owned Bevy gameplay.
Local Quick Play uses a browser-local Bevy authority without network transport.
Online rooms use the same Bevy gameplay path through Lightyear raw links over
WebRTC. Bevy owns player, enemy, projectile, arena object, knockback, contact,
and explosion collision state exposed in snapshots.

Presentation systems may run local motion for particles, camera polish, break
feedback, impact sparks, flashes, pulses, and other renderer effects. Those
effects are driven by snapshots and events as though they came from a remote
authority. They do not decide collisions, damage, movement, pickup collection,
wave progression, score, or match results.

## Game Simulation

- Rust/WASM fixed-tick gameplay runtimes
- Simulation state kept separate from presentation entities and Vue state
- Local and online play consume the same authority bridge
- Host browser owns authoritative state for multiplayer
- Guests send inputs and render host snapshots

The active gameplay runtime owns enemy AI, waves, pickups, damage, breakables,
scoring, match lifecycle, snapshots, gameplay events, and all gameplay-relevant
physics/collision. The TypeScript browser shell sends input commands to the
runtime and renders the snapshots and events it returns.

Local offline play uses a browser-local authority boundary: the local UI
behaves like a client connected to a local authority. It sends player input
commands and renders authoritative snapshots/events instead of reaching into
simulation state directly.

For browser-created online rooms, the host browser owns the Bevy gameplay
instance and each guest connects through Lightyear raw links over WebRTC
DataChannels. Guests may predict their own player movement and interpolate
remote state for smoothness, but prediction never becomes gameplay authority.

Host rooms expose bounded health diagnostics for tick cost, render frame rate,
entity pressure, peer count, snapshot cadence, and peer responsiveness. These
diagnostics are observational; they do not move gameplay authority out of the
host browser.

## Game Runtime Boundary

The `/game` route mounts a client-only browser runtime shell. The runtime shell
owns start, stop, resize, focus, blur, cleanup, and raw input capture.

UI shell state and input intent stay separate from game simulation state.
Renderers and game authority adapters read explicit runtime data instead of
using Vue component state as authoritative gameplay state.

The local `/game` flow creates a browser-local Bevy authoritative match with
the canonical arena and local player slots. It does not require Cloudflare
signaling after the client bundle and assets are available locally. The game
authority starts the wave sequence only when the player starts the run from the
HUD.

## Multiplayer

- WebRTC DataChannels for browser-to-browser game traffic
- Lightyear raw-link packets for browser-created room gameplay state
- Host-browser-as-server room topology
- Guests connect only to the host
- STUN-discovered direct browser ICE candidates

The same WebRTC flow is used for LAN and online rooms. Signaling returns an
`iceServers` entry for `stun:stun.cloudflare.com:3478`, so browsers can discover
public candidates and attempt a direct connection. No TURN server or gameplay
relay is configured. If the browsers cannot establish a direct path, the room
connection fails with the canonical unsupported-network outcome.

Invited clients receive generated player ids from signaling. The room contract
has no fixed gameplay seat cap; an accepted invite joiner becomes an active
fighter owned by the host browser's game authority after choosing a supported
input in the lobby.

## Signaling

- WebSocket signaling on Cloudflare Workers
- Durable Object per room

The Durable Object keeps short-lived room state and relays WebRTC signaling
messages:

- room id
- host socket
- guest sockets
- SDP offers and answers
- ICE candidates
- room metadata
- cleanup when the room empties

No game simulation runs in Cloudflare Workers or Durable Objects.

## Cloudflare Services

- Cloudflare Workers for the Nuxt application
- Cloudflare Durable Objects for signaling room coordination
- Cloudflare STUN for direct WebRTC candidate discovery

Cloudflare does not run gameplay simulation and does not relay game traffic.

## Architecture Rule

Gameplay-relevant state lives in the Rust/WASM gameplay runtime running in the
browser that owns the active authority. Cloudflare only hosts the website and
coordinates WebRTC setup.
