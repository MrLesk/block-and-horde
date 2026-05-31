# Block & Horde Stack

## Product Shape

Block & Horde is a browser-first cooperative arena game inspired by the old
two-player Boxhead Flash games. The downloaded browser client contains the
complete playable game. After the client bundle and game assets are available
locally, a player can start and play a local room without Cloudflare or any
network service.

Online and LAN play use the same browser-to-browser room model. A player browser
hosts the authoritative match for connected peers, and guests send inputs to
that host browser. Block & Horde does not use an authoritative backend gameplay
server.

## Application Platform

- Nuxt 4
- Vue 3
- TypeScript
- Rust compiled to WebAssembly for the game core
- Tailwind CSS 4 latest
- Bun for package management and local scripts
- Cloudflare Workers for hosting

Nuxt owns the public website, lobby UI, invite links, game route, browser shell,
and HTTP/WebSocket signaling endpoints. The game client runs inside a
client-only Nuxt view. Nuxt and TypeScript do not own gameplay simulation or
gameplay-relevant physics.

Local development uses `bun run dev`. That command exposes the app through a
local Wrangler Worker with the room Durable Object binding while Nuxt runs
behind it with HMR.

The Rust/WASM game core is part of the client bundle. TypeScript loads it in the
browser and talks to it through an explicit authority bridge.

## Rendering

- PixiJS v8
- 2D top-down sprite rendering over Rust/WASM-owned 2D simulation state
- Sprite sheets and atlases for players, enemies, weapons, pickups, props,
  walls, projectiles, world markers, and effects
- Renderer-owned batching, object pooling, culling, particles, camera shake,
  interpolation, resize handling, and screen/world-space polish

PixiJS v8 is the game scene renderer. It presents host-authored simulation
snapshots and gameplay events as 2D sprites, containers, text, markers,
particles, and transient effects. The Rust/WASM game core owns gameplay
positions, aim and facing vectors, physics, damage, pickup collection, waves,
and match state.

Rendering reads simulation snapshots and gameplay events as data. PixiJS display
objects, camera transforms, interpolation buffers, sprite animation state,
sorting, culling, transient effects, and resize state belong to the renderer and
do not mutate authoritative simulation state. Sprite orientation, selected
animation frames, scale, tint, screen-space markers, particles, and visual
effects are presentation only and do not change gameplay physics bodies or
gameplay state.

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

The current game scene renderer is PixiJS v8. Extra PixiJS ecosystem libraries
are allowed only when they remove concrete presentation complexity.

- PixiJS sprites, containers, graphics, text, sprite sheets, asset loading, and
  particle-friendly display objects are the default implementation for actors,
  props, pickups, projectiles, world markers, and transient effects.
- Native WebAudio `AudioBuffer` playback is the current implementation for
  short committed WAV gameplay cues.
- Imported animation or post-processing libraries are not part of the supported
  stack unless a concrete game-scene requirement needs them.

Helper libraries must remain presentation-only. They cannot own gameplay state,
physics, collision, damage, input, wave rules, or multiplayer authority.

## Physics

- Rapier 2D in the Rust/WASM game core
- Fixed-step gameplay physics
- Gameplay-relevant physics owned by the active game authority

Rapier handles player and enemy bodies, knockback, explosions, breakables,
barrels, projectiles, and gameplay-relevant debris inside the Rust/WASM game
core. The browser hosting the match owns that core instance for multiplayer.
Offline local play owns the same kind of core instance in the local browser.

TypeScript and the PixiJS renderer may run presentation-only local motion for
particles, camera polish, visual debris, impact sparks, gore, flashes, and other
renderer effects. Those effects are driven by snapshots and events as though
they came from a remote authority. They do not decide collisions, damage,
movement, pickup collection, wave progression, score, or match results.

## Game Simulation

- Rust/WASM fixed-tick game core
- Simulation state kept separate from PixiJS display objects and Vue state
- Local and online play consume the same authority bridge
- Host browser owns authoritative state for multiplayer
- Guests send inputs and render host snapshots

The game core owns enemy AI, waves, pickups, damage, breakables, scoring, match
lifecycle, snapshots, gameplay events, and all gameplay-relevant physics. The
TypeScript browser shell sends input commands to the core and renders the
snapshots and events it returns.

Local offline play uses the same boundary as online play: the local UI behaves
like a client connected to a local authority. It sends player input commands and
renders authoritative snapshots/events instead of reaching into simulation
state directly.

For online rooms, the host browser owns the game core instance. Guests may
predict their own player movement and interpolate remote state for smoothness,
but prediction never becomes gameplay authority.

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

The local `/game` flow creates a browser-local authoritative match with the
canonical arena and local player slots. It does not require Cloudflare signaling
after the client bundle and assets are available locally. The game authority
starts the wave sequence only when the player starts the run from the HUD.

## Multiplayer

- WebRTC DataChannels for browser-to-browser game traffic
- Host-browser-as-server room topology
- Guests connect only to the host
- Direct browser ICE candidates

The same WebRTC flow is used for LAN and online rooms. Signaling returns an
empty `iceServers` array, so browsers gather direct ICE candidates and connect
without a relay service.

Online guests receive generated player ids from signaling. The online room
contract has no fixed gameplay seat cap; an accepted online joiner becomes an
active combat player owned by the host browser's game authority after choosing a
supported input in the lobby.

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

Cloudflare does not run gameplay simulation and does not relay game traffic.

## Architecture Rule

Gameplay-relevant state lives in the Rust/WASM game core running in the browser
that owns the active authority. Cloudflare only hosts the website and
coordinates WebRTC setup.
