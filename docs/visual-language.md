# Block & Horde Visual Language

This document defines Block & Horde's game presentation, player interface, and
asset rules. Gameplay behavior remains authoritative in
[gameplay.md](gameplay.md); presentation never changes those rules.

## Art Direction

Block & Horde uses an original, block-built industrial survival language:
chunky silhouettes, hard edges, scarred concrete, improvised metal defenses,
warm hazard colors, and high-contrast cooperative markers. The top-down arena
must remain readable when fighters, enemies, projectiles, and placed objects
overlap under pressure.

The arena uses dark neutral concrete and restrained floor variation. Interactive
objects carry brighter shape and hazard cues. Players use distinct cooperative
colors. Enemies share a hostile family while preserving role-specific shape.
Explosions use brief warm cores, rings, and sparks that clear quickly enough to
keep threats visible.

There is no visible placement grid. Barricade previews show their final
orientation and valid endpoint snap directly in the world.

## Presentation Ownership

Bevy owns the game canvas:

- arena floor, boundaries, entrances, and spawn footprint
- actors, weapons, projectiles, pickups, and arena objects
- camera framing, depth order, animation, and culling
- placement previews and world-space combat indicators
- transient flashes, particles, damage feedback, and explosion effects

Vue owns player-facing application views and DOM interface:

- home
- local ready room
- host lobby
- invite lobby
- arena chrome
- pause
- results
- room ended
- unsupported network

Both layers consume host-authored snapshots and events. Neither writes
authoritative gameplay state. Presentation-only camera motion, particles,
labels, audio, and interpolation never create collision, damage, inventory,
placement, wave, or network state.

## Camera And Local Focus

The camera is top-down, screen aligned, and does not rotate during play. Local
play frames all fighters controlled by the browser and expands as they spread
out. An online guest frames only that guest's fighter. An online host frames
host-local fighters; a host with no local fighter sees an arena overview.

Camera shake is brief and proportional to readable impact. Routine fire avoids
unnecessary shake. Heavy weapons, nearby explosions, and player-down events may
produce short impulses with fast recovery.

## Actor Readability

Every actor must be identifiable from silhouette at combat scale.

- Players have strong cooperative colors, readable facing, a visible equipped
  item, and stable local identity markers.
- Zombies form the baseline horde silhouette.
- Runners are leaner and visually faster, with a forward-weighted pose.
- Brutes are wider, heavier, and visibly built to break structures.
- Spitters have a distinct ranged silhouette and a readable projectile windup.

Actors use directional presentation derived from authoritative aim, movement,
or target direction. Presentation may animate movement, attack, damage, downed,
revive, and defeat states, but animation never decides their timing or outcome.

## Arsenal And Defense Readability

Each canonical ID has a distinct held, pickup, projectile, preview, or placed
silhouette as appropriate:

- `sidearm`
- `scattergun`
- `grenade`
- `repeater`
- `barricade`
- `volatileDrum`
- `tripCharge`
- `boltDriver`
- `remoteCharge`
- `breachLauncher`

The Sidearm reads as a compact precision weapon; the Scattergun as a broad
close-range weapon; the Repeater as sustained fire; the Bolt Driver as a heavy
linear weapon; and the Breach Launcher as an explosive area weapon. Grenades,
Trip Charges, Remote Charges, and Volatile Drums use different trigger and
hazard silhouettes so players can distinguish them without reading a label.

Barricades show clear endpoints and facing. Reinforced Barricades add a visible
durability treatment without changing their footprint. Volatile Drums and arena
drums carry unmistakable explosive markings and remain distinct from crates.

## Combat Feedback

Combat feedback is derived from host gameplay events and snapshot changes:

- weapon fire creates a short weapon-specific muzzle or launch cue
- damage creates a bounded flash on the affected entity
- destruction creates a short breakup effect without persistent gameplay debris
- explosions show the authoritative radius and affected direction with a brief
  core, ring, sparks, and knockback streaks
- pickups create a compact collection pulse
- placement rejection keeps the preview visible long enough to understand the
  blocked location; build-cap rejection presents `Build limit reached`
- enemy defeat and Momentum milestone unlocks are distinct but do not obscure
  active threats
- wave transitions use entrance and pressure cues rather than full-screen
  interruption
- downed and revive states remain visible in dense combat

Prediction may show immediate movement and weapon feedback for the guest's own
fighter. Predicted feedback must be visually replaceable by the next host
snapshot and may not imply unconfirmed damage, pickups, placement, or unlocks.

## HUD And Player Copy

The arena is the primary surface. Global chrome stays compact and may show wave,
time, score, Team Momentum, active milestone effects, and the focused local
fighter's selected item. Per-fighter health, downed state, and identity remain
near the actor when density allows.

Local play uses a narrow global status rail and a horizontally scrolling fighter
rail. The global rail shows wave state, Team Momentum credits and chain, score,
time, and wave pressure. Each fighter card shows health, downed and revive
progress, selected item name, ammunition or build uses, capacity, and cooldown.
The fighter rail keeps every one of the sixteen local fighters reachable without
expanding over the center of the arena. On touchscreens it sits above the twin
sticks and item controls.

Pause and results are focused overlays over the held arena. Pause offers resume,
end, and home actions. Results use the authoritative end reason and show score,
wave, time, and enemy defeats, with the next fight as the primary action.

Labels use player language: hosting, joining, inviting friends, starting a
match, surviving waves, weapons, build uses, and connection problems. Player
views do not expose authority, ticks, raw links, WebRTC, ICE, STUN, signaling,
or Durable Objects.

The unsupported-network view uses exactly:

- `This network can't connect to the room`
- `Try another network, turn off a VPN, or play together on the same Wi-Fi.`
- `Try Again`
- `Back Home`

## Touch And Dense Rooms

Desktop, touch, and gamepad players receive the same gameplay information.
Touch controls leave the combat center visible and keep movement, aim/fire,
selection, health, and ammo/build uses reachable without covering the focused
fighter.

Local ready-room and host-lobby layouts support up to sixteen local control
claims. Online lobbies do not assume a fixed admission count; the roster owns
its scrolling region while primary room actions remain visible.

## Audio

Audio is presentation-only and initializes after a player gesture permits
browser playback. Weapons, impacts, explosions, pickups, wave changes, downed
players, revives, placement rejection, and milestone unlocks use short,
distinct cues. Audio timing never controls simulation or network behavior.
The browser does not construct or play an audio clip before the first pointer
or keyboard gesture. Gameplay events select sounds only after that permission.

## Asset Contract

Source assets live under:

```text
assets/source/game/
```

Runtime assets served by Nuxt and Cloudflare live under:

```text
public/assets/game/
```

Attribution and license records live at:

```text
assets/source/game/ATTRIBUTION.md
```

Every production asset is project-owned or has an explicitly recorded,
compatible license. Runtime assets must have transparent edges where needed,
stable orientation, readable combat-scale previews, and a manifest entry.
Generated source art is not a runtime asset until it has been reviewed, cleaned,
exported, registered, and recorded in attribution.

The runtime manifest registers the complete directional actor set, all ten
canonical weapon/tool icons, every projectile silhouette, arena objects,
effects, interface textures, and presentation sounds. Bevy loads actor,
projectile, pickup, and arena-object textures from the same runtime asset tree;
Vue uses the canonical tool icons in fighter status cards. The TASK-107.5 source
record beside its generated sheets records the built-in generation prompts,
project ownership, export process, contact sheet, and combat-scale preview.

Do not copy, trace, recolor, or imitate third-party game art, characters,
interfaces, logos, audio, maps, or branding. Production assets must express
Block & Horde's own world and rules.

## Presentation Validation

Visual validation covers:

- all four enemy roles at combat scale
- every weapon and build tool in its relevant held, projectile, pickup, preview,
  or placed state
- valid, snapped, blocked, spawn-footprint, and build-limit placement feedback
- solo and sixteen-local-player camera framing
- dense online rooms without global HUD collapse
- desktop and touch layouts
- down, revive, explosion, chain reaction, Momentum, wave, pause, results,
  room-ended, and unsupported-network states

Screenshots and browser checks verify readability; authoritative tests verify
the gameplay outcomes beneath the presentation.
