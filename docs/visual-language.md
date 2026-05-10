# Block & Horde Visual Language

This document defines the first playable visual direction and asset workflow for
Block & Horde. Gameplay rules remain authoritative in [gameplay.md](gameplay.md)
and stack decisions remain authoritative in [stack.md](stack.md).

## Art Direction

Block & Horde uses a clean blocky orthographic 3D style built from chunky low
poly silhouettes, hard edges, and a small set of high-contrast team and threat
colors. Characters, weapons, pickups, and arena objects read as compact
physical pieces in an arena rather than flat tactical tokens.

The arena is dark neutral concrete with bright interactive objects. Players use
cool cooperative colors, enemies use sick greens and deep reds, pickups use
simple icon shapes on small raised blocks, and explosions use warm light with
sharp debris edges. The playable room uses the arena itself as the primary
surface, with the HUD floating over the combat space and compact overhead
player indicators rendered from current simulation health and weapon state.

The style is original to Block & Horde. Do not use, trace, copy, or recolor
original Boxhead assets, logos, names, UI, models, sprites, sounds, or protected
branding.

## Camera And Motion Feel

The game camera is orthographic and fixed at a screen-aligned oblique angle
above the arena. The renderer presents the world as simple 3D mesh groups, but
gameplay remains a 2D Rapier simulation. The camera does not rotate during gameplay. Local play
frames the active player set: it uses a wide close-range zoom when active local
players are near each other and zooms out when they separate, while keeping
enough margin for incoming enemies, pickups, barrels, walls, entrances, and
pressure lanes to remain understandable on desktop and mobile viewports.

Camera shake is short, directional, and gameplay-weighted:

- pistol hits: no camera shake
- shotgun shots: small local kick
- grenade and barrel explosions: short screen shake with fast recovery
- player downed: brief impact pulse

Particles, flashes, and lighting-style effects are renderer polish. They do not
drive gameplay state.

## Combat Feedback

Combat feedback is transient renderer-owned presentation derived from host
simulation snapshots and gameplay events.

- Weapon-fired events create a short muzzle flash in the firing direction.
- Pistol rounds and shotgun pellets render as a single in-flight projectile
  without a separate trail streak, so each shot reads as one round leaving the
  weapon barrel.
- In-flight grenades show a fuse spark and blast-radius ring from projectile
  `ageTicks`, `lifetimeTicks`, and `blastRadius` in the host snapshot.
- Projectile disappearance between host snapshots creates an impact spark at
  the last authoritative projectile position.
- Enemy, player, and breakable health loss between host snapshots creates a
  brief warm damage flash on the affected object.
- Enemy-defeated events create a stronger damage spark at the event source.
- Breakable-destroyed events create a stronger damage spark and a short bounded
  debris burst at the destroyed object. Crate bursts can align with spawned
  gameplay debris; barrel bursts are visual-only fragments.
- Pickup-collected events create a compact green pickup pulse at the collected
  pickup position.
- Player-downed events create a pale impact pulse at the downed player and can
  add brief camera feedback.
- Downed-player revive state from host snapshots creates a compact revive marker
  at the downed player. Active revive progress uses warm cooperative color;
  blocked revives use danger color.
- Player-revived events create a short green recovery pulse at the revived
  player.
- Explosion events create the explosion core effect, a visible blast-radius
  ring, bounded debris fragments, short impulse streaks toward affected objects,
  and bounded camera feedback scaled by the event radius.
- Spawning enemies create entrance warning presentation directly from host
  snapshots: a hostile marker pulse at the entrance, a translucent enemy
  silhouette during the warning window, and a short emergence pulse when the
  enemy becomes active.

These effects do not create hitboxes, move physics bodies, apply damage, change
inputs, alter pickup state, or become authoritative multiplayer state.

## Audio Feedback

Game audio is runtime presentation derived from host gameplay events and local
authoritative snapshot deltas. It uses short committed WAV assets decoded into
WebAudio buffers. It is optional and starts only after a player gesture allows
browser audio.

- Weapon-fired events play short weapon-specific cues for pistol, shotgun, and
  grenade fire.
- Projectile disappearance and entity health loss between snapshots can play
  brief impact and hit cues.
- Pickup-collected, explosion, wave-started, wave-cleared, and player-downed
  events play distinct short cues.
- Player-revived events and down-to-alive player state transitions in host
  snapshots play revive cues.

Audio cues are bounded and presentation-only. They do not affect simulation,
networking, rendering authority, input handling, damage, pickups, waves, score,
or match lifecycle.

## Readability Rules

Every gameplay object must remain identifiable at combat scale.

- Player silhouettes are wider and cleaner than enemy silhouettes, with a
  visible head, torso, weapon side, feet, and ground shadow.
- The first sixteen active player slots use visually distinct player identity
  colors in the lobby and in combat. Later player slots may reuse those color
  families with deterministic shade variations.
- Player and enemy silhouettes are directional mesh groups. Actors rotate around
  the vertical axis from authoritative aim, movement, or target direction.
- Active players show compact in-world health, current weapon, and ammo markers
  above the character. This presentation is derived from host health, weapon,
  and ammo state.
- Zombies, brutes, and runners share hostile color language. Brutes are wider,
  darker, and heavier; runners are smaller, warmer, and visually sharper so
  late-wave speed pressure is readable before contact.
- Pickups must be identifiable by shape as well as color and must read as
  raised objects sitting on the floor.
- Barrels must be visually distinct from crates because barrels explode. Crates,
  barrels, walls, and debris use visible top and side faces.
- Gameplay debris uses chunk rotation, warm neutral tint, and short motion so it
  reads as physical debris without looking like a pickup or enemy.
- Projectiles and hit effects use mesh height, emissive materials, and shadows
  so bullets, shells, grenades, sparks, and debris read above the floor without
  becoming gameplay state.
- Projectiles and hit effects must not hide enemy contact or player health.
- Explosion rings and impulse streaks must fade quickly enough that players can
  still read threats inside the blast area.
- Spawn warning markers must sit above entrance art but below active combat UI,
  and must leave the enemy silhouette readable as it emerges.
- Damage flashes and muzzle flashes must be short enough that silhouettes remain
  readable during dense combat.
- UI markers sit above gameplay art and use thin bright strokes.
- Combat player state is not assigned to screen corners or arena-edge player
  panels. The arena keeps player life, weapon, and ammo readable above each
  player.
- Local joining surfaces use square player slots before combat starts. They show
  active local players plus the next open slot, reaching two rows of eight at
  full capacity without placing joining controls over the arena. Lobby layouts
  make the player roster the primary surface, with room status and actions kept
  compact. Online host lobbies use one player roster for host-local and online
  players. Unclaimed host-lobby slots use compact control cards for keyboard,
  mouse, joystick/gamepad, and invite actions. These cards use consistent
  icon-library glyphs for mouse, gamepad, globe/invite, and arrow controls, with
  overflow opened from the roster instead of a separate online panel.
- HUD weapon copy uses player terms such as ready, recovering, shells, and
  throws. It does not show tick counts, protocol fields, or networking details.

Runtime characters, enemies, breakables, pickups, projectiles, and effects are
Three.js mesh groups generated by renderer code. Character and enemy groups have
feet at the simulation position, body height above the floor, and a visible
weapon side. Player characters carry chunky, readable equipped-weapon props in
hand; pistols, shotguns, and held grenades may be oversized and simplified so the
selected weapon reads at combat zoom. Props and pickups use raised, toy-like
geometry with shape-first silhouettes rather than flat labels or small
decorative marks. Pickups and dropped weapon loot are intentionally oversized
arcade objects so they stay readable at combat zoom; this presentation does not
change pickup radius, pickup amounts, or inventory behavior. Shadows, material
choices, mesh height, emissive flashes, and particles are renderer presentation
metadata and do not change simulation collision bodies, damage, pickup radius,
or multiplayer state.
Ammo pickups read as dark-cased ammo boxes with exposed brass rounds. Weapon
pickups read from their weapon silhouettes, with shotguns using a long
double-barrel profile and warm stock or pump accents. Grenade pickups, thrown
grenades, held grenades, and grenade indicators use oversized round bodies,
dark bands, pins, levers, fuses, or caps so they do not read as generic dark
spheres. Breakable crates, explosive barrels, and debris use chunky top faces,
side trim, and bright hazard accents where useful so each prop remains distinct
from pickups and enemies. Procedural actors, enemy variants, props, and pickups
use chunky silhouette changes, visible top faces, side trim, and raised icon
geometry instead of small decorative detail that disappears at combat zoom.
Enemy variants share the same blocky construction rules as the base zombie:
heads stay aligned over the torso column, legs and feet stay inside the body
footprint, and only arms, jaws, and attack-facing details extend beyond the body
silhouette.

## Asset Locations

Source assets live under:

```text
assets/source/game/v1/
```

Runtime assets served by Nuxt and Cloudflare Workers live under:

```text
public/assets/game/v1/
```

Attribution and license notes live at:

```text
assets/source/game/ATTRIBUTION.md
```

## Asset Production Workflow

Production gameplay assets are original Block & Horde artwork. Source concepts
can be drawn directly or generated as reference images, but committed runtime
assets must have clear commercial-use rights, stable orientation, game-scale
readability, and project-owned attribution records.

Actor candidates start from a clean original multi-view concept sheet: front,
side, back, and oblique views on a transparent background, with consistent
proportions, no shadows baked into the silhouette, and no unrelated canvas
artifacts.

Generated or externally assisted models are not runtime assets by default. A
model must be oriented, rebuilt or decimated into controlled low-poly topology,
assigned project-owned materials, scaled to simulation units, and checked in
the oblique game camera before it can become a committed gameplay asset.

Standard zombie runtime art is a from-scratch procedural Three.js actor built
from named low-poly mesh parts for torso, head, jaw, arms, legs, feet, and
hostile face markers. Its source-concept proportions read as an oversized pale
green cube head, dark torn shirt, brown pants, heavy dark boots, forward arms,
red eyes, and small damaged patches. The renderer owns the zombie idle, walk,
and attack poses as presentation state derived from authoritative enemy
snapshots. Specialized enemy variants such as brutes and runners also use
authored procedural Three.js geometry.

Tools, models, background removers, textures, and source references with
non-commercial terms, incompatible territory restrictions, unclear output
rights, or protected third-party game identity are not used for production
assets unless a separate compatible license is recorded in the attribution
file.

## Renderer Contract

Enemy render facing is derived from simulation state. Enemies with a target face
their target player even when bullet or explosion pushback moves them away.
Enemies without a target use movement or knockback direction as the fallback
facing cue. Spawning enemies use host-owned spawn timing fields for warning
progress; the renderer does not invent its own spawn schedule.

Three.js renderer code owns scene object creation, material reuse, mesh pooling,
camera projection, lights, shadows, transient effects, and cleanup. Renderer
code may use committed image assets for HUD icons or UI overlays, but gameplay
actors and props are not flat rotated sprites.

## License And Attribution

Committed visual and audio assets are project-owned Block & Horde artwork. They
do not include third-party art, original Boxhead assets, or protected branding.
Attribution and license records for runtime game assets are kept under
`assets/source/game/`.
