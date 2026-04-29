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

- PixiJS
- 2.5D oblique rendering over 2D simulation state
- Oblique sprites for players, zombies, weapons, pickups, props, and effects
- Camera shake, particles, lighting-style effects, and screen-space polish in
  the renderer

PixiJS is the preferred renderer because the game remains fundamentally 2D
while presenting the arena with raised 2.5D sprites, shadows, fake height, and
y-sorted depth.

Rendering reads simulation snapshots and gameplay events as data. Pixi display
objects, camera position, interpolation buffers, transient effects, and resize
state belong to the renderer and do not mutate authoritative simulation state.
The first playable renderer loads the `first-playable` asset bundle from the
game asset manifest and maps simulation entity kinds to oblique sprite aliases
at the rendering boundary. Character, enemy, prop, pickup, projectile, and
effect sprites use renderer-owned foot anchors, fake vertical offsets, ground
shadows, and y-depth sorting without changing Rapier bodies or gameplay state.

### Rendering And Audio Helper Libraries

The current runtime dependency is PixiJS itself. Extra PixiJS ecosystem
libraries are allowed only when they remove concrete presentation complexity.

- PixiJS `ParticleContainer` and `Particle` are the default implementation for
  high-volume transient sparks, debris flecks, muzzle particles, and explosion
  particles.
- `pixi-filters` v6 is the supported filter package for selective PixiJS v8
  post-processing such as bloom, glow, shockwave, or color adjustment.
- Native WebAudio `AudioBuffer` playback is the current implementation for
  short committed WAV gameplay cues. `@pixi/sound` v6 remains the supported
  package if audio complexity grows beyond direct buffer playback.
- `@pixi/particle-emitter` is not part of the supported stack. Renderer-owned
  effects should use direct PixiJS entities or `ParticleContainer` unless a
  concrete effect requires declarative emitter configuration.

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
- Simulation state kept separate from Pixi display objects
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
