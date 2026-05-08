# Block & Horde Stack

## Product Shape

Block & Horde is a browser-first cooperative arena game inspired by the old
two-player Boxhead Flash games. The game should run as a website, support both
LAN and online play through the same code path, and avoid hosting an
authoritative game server.

## Application Platform

- Nuxt 4
- Vue 3
- TypeScript
- Tailwind CSS 4 latest
- Bun for package management and local scripts
- Cloudflare Workers for hosting

Nuxt owns the public website, lobby UI, invite links, game route, and backend
HTTP/WebSocket endpoints. The game client runs inside a client-only Nuxt view.

Local development uses `bun run dev`. That command exposes the app through a
local Wrangler Worker with the room Durable Object binding while Nuxt runs
behind it with HMR.

## Rendering

- Three.js
- Orthographic 3D scene rendering over 2D simulation state
- Low-poly/blocky meshes for players, zombies, weapons, pickups, props, walls,
  and effects
- Camera shake, particles, lighting-style effects, and screen-space polish in
  the renderer

Three.js is the game scene renderer because the game needs real actor yaw,
simple mesh height, cast shadows, and raised props while the gameplay remains a
2D Rapier simulation.

Rendering reads simulation snapshots and gameplay events as data. Three.js
objects, camera position, interpolation buffers, transient effects, lighting,
shadows, and resize state belong to the renderer and do not mutate
authoritative simulation state. Character and enemy groups rotate around the
vertical axis from host-owned aim or movement vectors. Mesh scale, height,
materials, shadows, and particles are presentation only and do not change Rapier
bodies or gameplay state.

### Rendering And Audio Helper Libraries

The current game scene runtime dependency is Three.js itself. Extra Three.js
ecosystem libraries are allowed only when they remove concrete presentation
complexity.

- Built-in Three.js geometry and materials are the default implementation for
  actors, props, pickups, projectiles, shadows, and transient effects.
- Native WebAudio `AudioBuffer` playback is the current implementation for
  short committed WAV gameplay cues.
- Imported model, animation, or post-processing libraries are not part of the
  supported stack unless a concrete game-scene requirement needs them.

Helper libraries must remain presentation-only. They cannot own gameplay state,
physics, collision, damage, input, wave rules, or multiplayer authority.

## Physics

- Rapier 2D WASM
- Fixed-step simulation
- Gameplay-relevant physics owned by the host browser

Rapier handles player/zombie bodies, knockback, explosions, breakables, barrels,
and dynamic debris. Client-side debris and particles can be cosmetic when they
do not affect gameplay.

## Game Simulation

- Custom fixed-tick game core
- Simulation state kept separate from Three.js scene objects
- Host browser owns authoritative state
- Guests send inputs and render host snapshots

The host owns zombie AI, waves, pickups, damage, breakables, scoring, and all
gameplay-relevant physics. Guests may predict their own player movement and
interpolate remote state for smoothness.

Host rooms expose bounded health diagnostics for tick cost, render frame rate,
entity pressure, peer count, snapshot cadence, and peer responsiveness. These
diagnostics are observational; they do not move gameplay authority out of the
host browser.

## Game Runtime Boundary

The `/game` route mounts a client-only browser runtime shell. The runtime shell
owns start, stop, resize, focus, blur, cleanup, and raw input capture.

UI shell state and input intent stay separate from game simulation state.
Renderers and simulation systems read explicit runtime data instead of using Vue
component state as authoritative gameplay state.

The local first playable `/game` flow creates a host-owned browser match in the
lobby with the canonical arena and local player slots. It does not seed preview
enemies, projectiles, or pickups. The host simulation starts the wave sequence
only when the player starts the run from the HUD.

## Multiplayer

- WebRTC DataChannels for browser-to-browser game traffic
- Host-browser-as-server room topology
- Guests connect only to the host
- Direct browser ICE candidates

The same WebRTC flow is used for LAN and online rooms. Signaling returns an
empty `iceServers` array, so browsers gather direct ICE candidates and connect
without a relay service.

Online guests receive generated combat player ids from signaling. The online
room contract has no fixed gameplay seat cap; every accepted online joiner is an
active combat player owned by the host simulation.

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

Gameplay-relevant state is authoritative on the host browser. Cloudflare only
hosts the website and coordinates WebRTC setup.
