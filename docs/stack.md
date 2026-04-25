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
- Cloudflare Workers for hosting

Nuxt owns the public website, lobby UI, invite links, game route, and backend
HTTP/WebSocket endpoints. The game client runs inside a client-only Nuxt view.

## Rendering

- PixiJS
- 2D top-down rendering
- Sprite atlases for players, zombies, weapons, pickups, and effects
- Camera shake, particles, lighting-style effects, and screen-space polish in
  the renderer

PixiJS is the preferred renderer because the game should remain fundamentally
2D while still being fast and visually modern.

Rendering reads simulation snapshots and gameplay events as data. Pixi display
objects, camera position, interpolation buffers, transient effects, and resize
state belong to the renderer and do not mutate authoritative simulation state.
The first playable renderer loads the `first-playable` asset bundle from the
game asset manifest and maps simulation entity kinds to those aliases at the
rendering boundary.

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
- Cloudflare Realtime TURN for relay fallback
- Public STUN where appropriate

The same WebRTC flow is used for LAN and online rooms. LAN connections should
usually resolve to local network candidates, while online rooms can use direct
peer connections or Cloudflare TURN when NAT traversal fails.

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
- Cloudflare Realtime TURN for WebRTC relay fallback

TURN is not self-hosted inside Workers. Cloudflare's managed TURN service is
used as infrastructure for hard NAT cases while the game logic remains inside
the browser host.

## Architecture Rule

Gameplay-relevant state is authoritative on the host browser. Cloudflare only
hosts the website, coordinates WebRTC setup, and provides TURN relay fallback.
