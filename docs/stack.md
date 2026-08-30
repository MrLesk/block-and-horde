# Block & Horde Stack

This document defines the implementation and deployment architecture for Block
& Horde. Gameplay rules are defined in [gameplay.md](gameplay.md), simulation
boundaries in [simulation.md](simulation.md), and transport messages in
[protocol.md](protocol.md). Product and quality outcomes that this architecture
must satisfy are defined in
[business-requirements.md](business-requirements.md).

## Runtime Ownership

Block & Horde runs as a website. The host browser owns authoritative gameplay
state in local and online play. Guest browsers submit input and present
host-authored state.

```text
Nuxt browser shell
  -> Rust/WASM input boundary
  -> host-owned 60 Hz simulation
  -> immutable snapshots and events
  -> Bevy presentation + Vue player interface
  -> Lightyear raw links over direct WebRTC for online peers
```

Cloudflare serves the site and coordinates connection setup. It never runs the
game simulation and never relays gameplay traffic.

## Pinned Toolchain

| Area | Selection |
| --- | --- |
| Package manager and scripts | Bun 1.3.11 |
| Browser application | Nuxt 4.4.2, Vue 3.5.33, TypeScript 6.0.3 |
| Styling | Tailwind CSS 4.2.4 |
| Deployment | Cloudflare Workers with static assets |
| Gameplay language and target | Rust 2021, minimum Rust 1.89, `wasm32-unknown-unknown` |
| Game runtime | Bevy 0.18.0 ECS and 2D presentation |
| Multiplayer runtime | Lightyear 0.26.4 raw connections |
| Browser bridge | wasm-bindgen 0.2.121 |

The repository contains one Rust crate, `block-and-horde-game-bevy`. It builds
as both `cdylib` and `rlib` and is divided into four public modules:

```text
game-bevy/src/
  simulation/   authoritative fixed-tick gameplay and public game state
  presentation/ Bevy scene state derived from immutable snapshots and events
  network/      Lightyear raw-link contracts and host/guest packet boundaries
  web/          wasm-bindgen browser boundary
```

Gameplay state is not duplicated in TypeScript. The Nuxt application owns the
website, routing, player-facing room flows, browser input collection, and DOM
interface. The Rust/WASM crate owns gameplay behavior and the Bevy-rendered game
scene.

The browser loads one shared WASM module for the persistent Bevy presentation
and every host authority instance. Local input is serialized through the same
`PlayerInput` and input-source boundary used by online hosts. A bounded browser
accumulator advances authority at 60 fixed ticks per second. It discards elapsed
wall-clock backlog after a hidden tab resumes, rather than fast-forwarding a
run, and forwards every produced immutable step output to presentation.

The game build runs `wasm-bindgen` after the Rust release build and writes the
browser loader and WASM binary to `public/game-runtime/`. These files are
generated deployment artifacts, remain ignored by Git, and are never edited as
application source. Bevy mounts its browser window into
`#block-and-horde-canvas` and uses WebGL2 for broad browser support.
The Nuxt app root creates that canvas once. Route changes hide or reveal it but
never replace it, so the Bevy window and GPU context survive navigation. Game
routes activate continuous presentation updates. Other routes deactivate
presentation work and switch the window loop to reactive low-power mode;
returning to the game sends an explicit wake before continuous updates resume.

Nuxt generates `.output/public` as static SPA output. The project-owned module
Worker in `server/cloudflare/worker.ts` is the only deployed Worker entry; root
`wrangler.jsonc` binds the static directory and signaling Durable Object.
Generated Nitro Worker output is not a deployment interface.

## Simulation And Presentation

The authoritative simulation advances at 60 fixed ticks per second. The host
publishes gameplay snapshots at 20 snapshots per second. Stable IDs, a
host-authored run seed, and integer tick timers make gameplay behavior
repeatable and testable.

Simulation entities and presentation entities are separate. Presentation reads
immutable snapshots and events; it never mutates the simulation. Bevy owns the
arena canvas, world sprites, camera, sorting, transient effects, and in-world
combat indicators. Vue owns the home, local ready room, host lobby, invite
lobby, arena chrome, pause, results, room-ended, and unsupported-network views.
Bevy resolves production entity textures from `public/assets/game/v1`, while
Vue uses the same canonical tool exports for the fighter HUD. Presentation-only
browser audio is event-driven and remains disabled until the first user gesture.

Presentation admits snapshots by match ID and monotonic snapshot sequence. A
new match retires the prior match ID and clears run-scoped scene and effect
state; stale snapshots and late frames from retired matches are ignored. The
browser inbox keeps at most eight distinct pending match transitions, coalesces
same-match snapshots to the newest sequence, and keeps the newest 256 ordered,
deduplicated cosmetic events. Overflow discards the oldest pending transition
or cosmetic event only; it never changes authoritative state.

Accepted 20 Hz snapshots interpolate moving entities over 50 milliseconds.
Spawns and destruction appear immediately, and corrections beyond three world
units snap to the host position. Scene, effect, camera, and moving-entity
revisions prevent unchanged presentation systems from reconciling every frame.
The browser package also exposes read-only presentation diagnostics for release
validation: focused fighter count, presented fighter count, and the current
camera frame. The diagnostics contain no authority handle and cannot change
simulation or presentation state.

Guests interpolate host-authored state. A guest retains at most 64
unacknowledged owned inputs and applies them to presentation-only movement, aim,
and a fire-edge cue. Each host acknowledgement removes completed inputs and
replays the remainder from the newest host position. Enemy state, damage,
projectiles, pickups, placement, ammo, cooldowns, structures, waves, Momentum,
score, and match lifecycle remain host-authored.

## Browser Networking

Each online guest has one direct `RTCPeerConnection` to the host. Lightyear raw
links carry binary gameplay packets through WebRTC DataChannels. Local-network
and internet play use the same room and WebRTC path.

The only ICE server configuration is:

```json
[
  { "urls": "stun:stun.cloudflare.com:3478" }
]
```

There is no TURN server, gameplay relay, authoritative game server, or separate
LAN transport.

Each host-to-guest connection has exactly two DataChannels:

| Label | Configuration | Ownership |
| --- | --- | --- |
| `bh-control-v1` | ordered and reliable | room lifecycle and reliable events |
| `bh-state-v1` | unordered with `maxRetransmits: 0` | binary Lightyear input and snapshot packets |

One Rust Lightyear raw `Link` backs each peer's state channel. The browser owns
the physical DataChannel and moves opaque byte arrays into and out of the link;
the Rust codec validates packet direction and content before authority or
presentation code receives it.

Connection setup has a 20-second deadline beginning after both peers apply
their remote descriptions. The host relays one transient `signal.ready`
confirmation after applying the guest answer so the guest cannot start the
deadline early. The attempt also fails immediately if the peer
connection reaches `failed` before both DataChannels are open. Failure closes
the peer and produces the player-facing unsupported-network outcome defined in
[gameplay.md](gameplay.md). Retry creates a fresh signaling socket and
`RTCPeerConnection` for the same room.

## Cloudflare Boundary

The Cloudflare deployment has two surfaces:

- Static assets serve the Nuxt browser shell and route fallback without Worker
  invocation.
- `/api/signaling` is the only path routed through Worker code.

One cryptographically random room ID maps to one SQLite Durable Object. The
Durable Object uses WebSocket hibernation and serialized socket attachments.
It persists only structural room changes:

- host identity
- browser session IDs
- accepted guests and their player IDs
- next player number
- room phase
- expiry

SDP offers, SDP answers, connection-ready confirmations, and ICE candidates are
relayed only to the intended socket and are never persisted. Gameplay input,
snapshots, events, pings, and
health data never enter signaling storage. Gameplay health pings travel on
`bh-control-v1`. Each browser sends one ping per ready peer every 15 seconds and
retires a peer after 45 seconds without inbound DataChannel activity. Ping,
pong, lifecycle, and event messages share one session-owned monotonic control
sequence.

Signaling accepts only the exact protocol envelope, rejects invalid data before
side effects, limits an envelope to 64 KiB, and applies bounded per-socket
message rates. A lobby host's accidental disconnect starts one 60-second
recovery alarm. The same browser session may resume before the alarm fires;
otherwise the room is deleted. Intentional lobby host leave promotes the first
accepted guest. Running host loss ends the room. Empty room metadata is deleted
immediately. Live migration between room owners is not supported.

Each accepted signaling frame is handled as one bounded event. Signaling uses
no intervals, timeouts, outbound sockets, or health pings, so an idle room is
eligible for hibernation. The only alarm is the lobby host recovery deadline.
Generated-package validation enforces the Workers Free limits of 20,000 static
files and 25 MiB per static file. Wrangler's deployment dry-run enforces the
3 MB Worker bundle limit. Runtime tests reject gameplay-shaped traffic before
relay, storage, or room lifecycle mutation.

## Capacity And Support Targets

Local play supports at most sixteen fighters. The online admission protocol is
uncapped. Release validation must demonstrate:

- one through sixteen local fighters
- host plus guest play
- eight real browser clients in one room
- one hundred synthetic transport peers
- direct-connection failure and fresh retry
- disconnect, pause, restart, touch, and gamepad flows

Capacity targets do not authorize moving simulation or gameplay traffic to
Cloudflare.

## Validation

The foundation and completed runtime expose validation for:

- Nuxt lint and strict typecheck
- Rust formatting, native check, WASM release build, and Rust tests
- generated WASM size below Cloudflare's 25 MiB per-file asset ceiling
- application tests
- a real Chromium home-to-game-to-home-to-game persistent-canvas smoke
- Cloudflare configuration and deployment dry-run
- local Worker smoke
- multi-client and network-impairment smoke
- sixteen-player local coverage
- eight-browser room coverage
- one-hundred-peer synthetic transport coverage
- diff whitespace checks

The automated browser scale smoke runs one host and seven guests. Application
tests route one hundred fighters through the same binary codec and Lightyear
raw-link boundary, and impairment tests drop and reorder state while preserving
reliable lifecycle order.

## Non-Negotiable Boundaries

- The host browser is authoritative.
- Cloudflare does not simulate or relay gameplay.
- Vue and Bevy presentation do not author gameplay state.
- LAN and online play do not fork into different transports.
- Direct connections use STUN only.
- There is one Rust/WASM Bevy crate and one gameplay contract.
- No compatibility runtime, parallel renderer, alternate adapter, or
  hand-maintained browser bridge exists alongside the canonical implementation.
