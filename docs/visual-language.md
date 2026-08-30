# Block & Horde Visual Language

This document defines Block & Horde's game presentation, player interface, and
asset rules. Gameplay behavior remains authoritative in
[gameplay.md](gameplay.md); presentation never changes those rules. The complete
player-visible quality and acceptance contract is defined in
[business-requirements.md](business-requirements.md#player-visible-quality).

## Art Direction

Block & Horde uses an original clean-line, top-down survival language. The arena
is viewed directly from above. Fighters and enemies are screen-facing stick
figures placed in that world, so the player sees each complete pose rather than
a foreshortened view of the body. Each figure uses a small set of readable
parts: head, compact body, limbs, pose, and held item. Their simple construction
must make large groups lively and easy to read without turning them into
detailed sprite characters.

Linework is crisp and stable. Outlines use deliberate curves or straight
segments, controlled stroke weight, and fixed attachment points. The game does
not use sketch wobble, animated line boil, jittered contours, or noisy
hand-drawn edges. Motion comes from clear poses and joint movement rather than
from redrawing unstable outlines each frame.

The arena uses broad, quiet surfaces and clean authored geometry so actors,
blood, projectiles, and defenses carry the action. Interactive objects use
clear shapes and hazard cues. Players use distinct cooperative colors. Enemies
share a hostile family while preserving role-specific shape. Explosions use
brief cores, rings, and particles that clear quickly enough to keep threats
visible.

There is no visible placement grid. Barricade previews show their final
orientation and valid endpoint snap directly in the world.

The presentation must read as one scene at normal gameplay zoom. Arena edges,
structures, paths, and marks use the same stable clean-line treatment as the
actors. An internal tile system may not expose square seams or short repeating
motifs. Terrain, actors, props, effects, and surface marks must share one visual
grammar rather than reading as separate asset packs. The exact review
conditions are defined under
[Player-Visible Quality](business-requirements.md#player-visible-quality).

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

Every actor must be identifiable from silhouette and pose at combat scale. The
stick-figure construction remains consistent across roles while proportion,
posture, movement, color, and equipment provide identity.

- Players have strong cooperative colors, readable facing, a visible equipped
  item, and stable local identity markers.
- Zombies form the baseline horde silhouette.
- Runners are leaner and visually faster, with a forward-weighted pose.
- Brutes are wider, heavier, and visibly built to break structures.
- Spitters have a distinct ranged silhouette and a readable projectile windup.

Actors use directional presentation derived from authoritative aim, movement,
or target direction. Presentation may animate movement, attack, damage, downed,
revive, and defeat states, but animation never decides their timing or outcome.
Locomotion speed, facing, state changes, projectile origin, and impact must
agree with authoritative movement and events. Visible sliding, frozen poses
moving across the floor, unstable direction changes, boiling or wobbling
outlines, detached limbs or equipment, and popping registration points fail
presentation review.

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
- damage, defeat, explosion, and destruction may add varied cosmetic blood,
  scorch, or surface marks that record the current fight without changing
  gameplay or hiding threats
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

Active play uses an original adaptive soundtrack. Restrained musical layers
build as wave pressure rises and release as the fight opens up. Layer changes
and loops remain smooth and do not restart at every wave transition. The score
stays below critical danger, down, revive, wave, placement, and weapon cues and
does not imitate them. Pause, results, leaving the arena, and a new run
transition or stop music cleanly without overlapping soundtrack instances.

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

The runtime asset registry covers the complete actor set, all ten canonical
weapon and tool icons, every projectile silhouette, arena objects, effects,
interface textures, and presentation sounds. Bevy loads actor, projectile,
pickup, and arena-object textures from the same runtime asset tree; Vue uses the
canonical tool icons in fighter status cards. A generated asset source record
must capture its prompt or construction input, project ownership, export
process, contact sheet, and combat-scale preview.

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
- adaptive soundtrack buildup, release, pause, match end, and restart without
  masked cues, broken transitions, or overlapping playback

Normal-zoom still captures verify composition and readability. Motion clips or
live browser review verify locomotion, facing, state transitions, weapon timing,
impact, effect lifetime, and camera behavior. A representative run verifies
that blood, scorch, and other surface marks vary, stay attached to the arena,
remain bounded, and clear for a new run. Asset presence, contact sheets, and one
favorable screenshot are not presentation acceptance. Authoritative tests
verify the gameplay outcomes beneath the reviewed presentation.
