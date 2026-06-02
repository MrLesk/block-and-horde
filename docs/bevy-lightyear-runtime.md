# Bevy And Lightyear Runtime

Local Quick Play uses the Bevy gameplay runtime as a browser-local authority.
Browser-created online rooms use the same Bevy gameplay runtime with Lightyear
raw links for host-owned gameplay state, guest input, and guest snapshot
delivery. The host browser remains authoritative; Cloudflare only serves the
website and coordinates room signaling.

## Current Slice

`game-bevy` contains the Bevy ECS gameplay loop for the host-owned part of a
match and a browser-loadable WASM bridge for TypeScript integration:

- fixed 60 Hz tick updates
- browser-local Quick Play through the Bevy simulation adapter
- host-computer and invited-fighter player entities
- latest-input application by player id and input sequence
- player movement intent, aim direction, firing state, selected weapon, weapon
  inventory, and last applied input sequence in browser snapshots
- zombie pursuit toward active players
- Bevy-owned player health, alive/down status, and contact knockback state
- weapon switching, per-weapon cooldown/ammo state, stable projectile identity,
  projectile travel, pistol fire, shotgun pellet creation, grenade projectile
  bounce, grenade fuse explosions against active zombies, and player-placed
  wall and barrel arena objects
- reset plus player and zombie removal for lobby roster and restart flows
- arena object registration, snapshot, inspection, removal, and reset
  through Bevy-owned ECS entities
- solid arena object collision for player movement, zombie movement, and
  projectile travel in the Bevy gameplay loop
- wave 1 spawning from Bevy-owned entrance arena objects, including spawn
  warning state and activation into moving zombies
- Bevy-owned wave clearing, clear score bonuses, intermission countdowns,
  automatic later-wave starts, canonical wave tuning, and later-wave brute and
  runner enemy mixes
- Bevy-owned zombie health, knockback, defeat state, enemy defeat count, and
  score updates for pistol projectile defeats
- Bevy-owned wave-started, wave-cleared, and enemy-defeated events mapped
  through the presentation-facing event contract
- active zombie contact attacks against alive players, including contact
  cooldowns, damage, knockback, and downing
- Bevy-owned pickup registration, snapshots, collection, health rewards, ammo
  rewards, shotgun shells, grenade uses, and pickup-collected events
- Bevy-owned reward pickup drops from every fifth enemy defeat and from wave
  clear intermissions, including deterministic reward ids and reward payloads
- Bevy-owned breakable damage for crates and barrels, deterministic crate
  pickup drops, barrel explosion events, and
  grenade explosion damage against breakables and alive players
- Bevy-owned cooperative revive state for downed players, including progress,
  combat blocking, restored health, and player-revived events
- Bevy-owned no-revive match failure with failed wave state and run result
  snapshots
- Lightyear client and server plugin construction at the app boundary
- Lightyear gameplay input and snapshot channels registered for raw-link
  client/server messaging
- browser-side Bevy Lightyear gameplay sessions that bind raw links to
  DataChannel-compatible transports for guest input and host snapshots
- room peer sessions use the Bevy Lightyear gameplay transport and feed guest
  render state from host-authored Bevy snapshots
- generated `wasm-bindgen` browser module under `app/game/bevy-core/generated`
- a Bevy presentation canvas mounted by Local Quick Play, online host rooms, and
  online guest rooms through the Nuxt game shell
- Bevy-authored arena presentation frame data for deterministic floor tiles,
  floor decals, visual wall corners, and snapshot-driven wall, entrance, spawn,
  crate, barrel, buildable-wall, and placed-barrel sprites
- Bevy-authored combat presentation frame data for directional player and enemy
  sprites, projectiles, pickups, transient event effects, local/remote markers,
  nameplates, health, ammo, weapon readiness, and down/revive indicators
- a TypeScript adapter that maps Bevy snapshots into the existing
  presentation-facing simulation snapshot contract
- Bevy room health diagnostics for fixed-tick cost, host render frame rate,
  connected peer count, binary outbound traffic cadence, last binary payload
  size, and entity pressure counts

The Bevy runtime is the canonical target for both gameplay authority and
game-scene presentation. The current implemented gameplay slice already owns
match state, physics, collision, waves, pickups, combat, revive, buildables, and
Lightyear room traffic. Browser mounting, asset loading, audio gesture bridging,
lobby handoff, room restart, HUD overlays, touch controls, and teardown are
still owned by the TypeScript room shell. Arena objects are Bevy-owned and solid
arena objects constrain actors and projectiles in the Bevy tick.
Entrance objects start the first horde wave and spawn warning-state zombies
that become active after the warning duration. The TypeScript adapter
accumulates render-frame elapsed time into fixed 60 Hz ticks, so sub-frame
display updates carry forward into host-owned Bevy motion. Player input carries
weapon switch intent through direct Bevy calls and Lightyear raw-link messages.
Bevy snapshots expose the selected weapon and per-weapon ammo/cooldown state
for the presentation-facing simulation contract. Pistol projectiles carry stable ids
and combat fields in snapshots, damage active zombies along the traveled
segment, and update Bevy-owned enemy defeat count, score, and wave defeated
count when a zombie is defeated. Shotgun and grenade firing create their
projectile snapshots, consume finite ammo, and apply cooldowns. Wall and barrel
firing validates placement in front of the player, consumes a finite use, and
registers a Bevy-owned arena object when the target space is clear. Grenades
bounce off walls and active zombies before their fuse expires, then emit
Bevy-owned explosion events, damage active zombies and alive players in the
blast radius, and apply explosion knockback. Explosion damage can down players
and emits the same `player-downed` event as contact attacks. Active zombies
apply Bevy-owned contact attacks against alive players, and downed players stop
moving, firing, and attracting enemy targets.
Downed-player snapshots expose revive progress, the current reviver, combat
block radius, and any active enemy blocking the revive. An alive teammate inside
the revive radius for the required hold restores the downed player to alive,
clears movement, firing, and knockback intent, and emits `player-revived`.
When every active player is down and no revive can complete, Bevy marks the
wave failed and ends the run with score, wave, survival time, and defeated
enemy result data. Bevy-owned pickups can grant health, refill already-held
limited weapons, and grant shotgun shells or grenade uses. Bevy-owned waves now
clear into intermission, then automatically start later waves with the
canonical enemy budget, cap, cadence, and brute/runner mix. Bevy-owned weapon
projectiles and grenade explosions can destroy crates and barrels. Destroyed
crates spawn one pickup; destroyed barrels emit an explosion event, damage alive
players in the blast, and do not create persistent arena objects. Every fifth
enemy defeat drops one ammo or health pickup at the defeated enemy
position, and each wave-clear intermission can drop one pickup at the spawn
marker, cycling through shotgun shells, ammo, grenades, and health.
Unsupported full-game operations remain explicit adapter errors instead of
silent substitute behavior.

## Bevy Presentation Migration

The migration target is a browser Bevy game scene that renders the committed
2D top-down asset family directly from Bevy-authored snapshots and gameplay
events. Bevy presentation owns the arena tile grid, terrain variants, entrance
markers, spawn marker, players, invited fighters, enemies, pickups,
projectiles, buildable walls, barrels, transient combat effects, camera
framing, and in-world player state. These systems remain presentation-only
unless a gameplay rule explicitly places data in the authoritative simulation.

The Nuxt game shell mounts the Bevy presentation path for Local Quick Play,
online hosts, and online guests. That path appends one canvas, loads committed
PNG references emitted by Bevy WASM, renders the deterministic tile grid,
decals, visual corners, arena object sprites, directional actors, projectiles,
pickups, event effects, and in-world player state, responds to resize, and
destroys the canvas and Bevy presentation state on unmount. Gameplay and
Lightyear authority remain in the existing Bevy gameplay runtime. Terrain,
decals, visual corners, labels, progress bars, markers, and event effects are
presentation-only; walls, entrances, spawn marker, crates, barrels, buildables,
players, enemies, projectiles, and pickups come from authoritative snapshots and
gameplay events.

Camera framing uses only fighters controlled by the current browser/computer.
Online hosts frame host-local same-computer fighters, and online guests frame
the guest's own fighter. Remote invited fighters still render in the arena, but
they do not pull another computer's camera away from its local players.

The implementation gaps are:

- retiring PixiJS game-scene runtime code and dependencies after Bevy
  presentation parity is proven

These gaps do not change the authority model. The host browser remains the
gameplay authority, guests send input, Cloudflare only hosts and coordinates
signaling, and presentation systems never author gameplay state.

The browser room environment supplies Bevy Lightyear factories by default:
hosts create a Bevy Lightyear simulation, guests create a Bevy Lightyear
gameplay client, and room peer sessions attach the raw-link transport over the
existing state DataChannel. Lower-level tests construct session helpers
directly when they need to isolate transport or validation behavior.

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
drain, and link status methods for this transport work. Browser-created rooms
use that Bevy Lightyear runtime by default. Cloudflare continues to host the
website and coordinate room signaling only. It does not run gameplay simulation
or relay authoritative match state.

The browser bridge can now bind a raw Lightyear link id to a binary
DataChannel-like transport. Inbound `ArrayBuffer`, typed-array, and `Blob`
messages become raw link packets, and outbound raw link packets are drained and
sent as binary DataChannel payloads while the channel is open. This is the
transport adapter for browser room gameplay.

The raw-link slice also carries Bevy gameplay messages through Lightyear:

- guests send `PlayerInput` over a client-to-server gameplay input channel
- the host drains those inputs into the Bevy pending-input queue before player
  input is applied
- the host publishes `GameplaySnapshot` over a server-to-client gameplay
  snapshot channel with a bounded round-robin peer budget each Bevy tick
- browser-side host and guest session helpers bind those Lightyear links to
  DataChannel-compatible transports and expose input, stepping, flushing, and
  snapshot draining for room-session integration

Browser-created rooms send guest gameplay input over Lightyear into the
host-owned Bevy world, flush host-authored Bevy snapshots back over the state
DataChannel, and map those Bevy snapshots into the existing presentation-facing
host snapshot shape. Room sessions do not send JSON gameplay snapshots on the
state channel. Room health diagnostics count recent Bevy fixed-tick cost, the
binary Lightyear raw-link flushes, and byte sizes as outbound room traffic.
The Rust transport queues snapshots for up to 12 connected peers per Bevy tick,
and the browser host drains a bounded peer set per rendered frame so large rooms
do not queue every peer's full snapshot on the same frame.

Online hosts render host-owned Bevy snapshots through a presentation-only
smoothing pass between fixed ticks. The pass uses the Bevy adapter accumulator
and current authoritative velocities to advance alive players, active enemies,
live projectiles, and intact dynamic arena objects for rendering only. It does
not mutate the authoritative snapshot, change queued input, or publish any
extra Lightyear state.

Online guests render host-authored snapshots through a presentation-only
interpolation pass. Remote players, enemies, projectiles, and arena objects are
drawn between the previous and current host snapshots, then the current guest's
fighter receives local presentation prediction from unacknowledged inputs. This
smooths movement without changing host authority and applies to the Bevy
snapshots that enter the presentation-facing shape. Prediction replays a bounded
window of unacknowledged local inputs, so the current guest sees movement, aim,
selected weapon, ammo, cooldown, and firing state react before the host snapshot
round trip completes. Unacknowledged guest firing inputs can also append
temporary presentation-facing projectiles with `prediction:` ids for the current
guest's selected weapon; those projectiles never enter the host simulation and
disappear when the host snapshot acknowledges the input or supplies the
authoritative projectile. Each guest render frame sends the latest local input,
refreshes the Bevy Lightyear peer state, and then derives interpolation and
prediction from the freshest host snapshot available in that frame so rendering
does not use a stale pre-input snapshot.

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

The opt-in multi-client browser smoke starts a real host and guest room,
selects guest input, starts the arena, verifies binary `bh-state-v1` traffic,
and then holds guest movement plus firing long enough to sample render-frame
cadence and guest fighter movement. That smoke path fails if Bevy Lightyear
state traffic stops, JSON gameplay state appears on the state channel, either
arena stalls below the local smoothness threshold, or the guest-controlled
fighter stays effectively stationary while input is held. The same smoke then
pauses and restarts back to the lobby, starts a second match in the same room
with binary Bevy Lightyear traffic, and verifies the guest can leave from the
restarted lobby while the host room stays open.

The same harness can apply deterministic DataChannel impairment for local
network-quality checks. `bun run validate:multi-client:latency` runs the room
flow with 110 ms one-way delay, up to 45 ms jitter, and 2% random loss on the
unreliable state channel. The reliable control channel is delayed and jittered
but not dropped. The harness reports sampled render frame rate, guest movement
distance, binary state-packet counts, and delivered/dropped/delayed message
totals so movement and ammo presentation work can be evaluated against repeatable
network conditions.

The in-process room scale harness validates the large-room transport path:

```bash
bun run validate:room-scale
```

It creates many online guest fighters with fake signaling and fake peer
connections, but still uses the real Bevy Lightyear gameplay sessions and binary
room transport. Fake DataChannel delivery is asynchronous, matching browser
`RTCDataChannel.send()` timing where peer receive work is not part of the
sender's call stack. The default target is 100 online fighters under a 100 ms
maximum host-step budget. `BLOCK_AND_HORDE_ROOM_SCALE_GUESTS` can be used to
probe other fighter counts.
