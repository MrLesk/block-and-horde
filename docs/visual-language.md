# Block & Horde Visual Language

This document defines the first playable visual direction and asset workflow for
Block & Horde. Gameplay rules remain authoritative in [gameplay.md](gameplay.md)
and stack decisions remain authoritative in [stack.md](stack.md).

## Art Direction

Block & Horde uses a clean blocky 2D top-down sprite style built from chunky
silhouettes, hard edges, and a small set of high-contrast team and threat
colors. Characters, weapons, pickups, and arena objects read as compact arcade
pieces in an arena rather than flat tactical tokens.

The arena is dark neutral concrete with bright interactive objects. Its floor is
a deterministic tile grid made from multiple concrete variants so the playable
space reads as a place instead of a single stretched texture. Arena walls,
entrance gates, crates, barrels, buildable barricades, floor decals, and hazard
markers use polished raster sprites with strong silhouettes and transparent
runtime edges. Players use cool cooperative colors, enemies use sick greens and
deep reds, pickups use simple icon shapes and oversized prop silhouettes, and
explosions use warm flashes with sharp spark edges. The playable room uses the
arena itself as the primary surface, with the global HUD kept minimal and
compact overhead player indicators rendered from current simulation health,
weapon, ammo, and local player state.

The Bevy presentation frame emits the arena floor tile grid, floor decals, and
visual wall-corner art as deterministic renderer data. Runtime wall segments,
entrance markers, spawn marker, crates, barrels, player-placed barricades, and
placed barrels are rendered from authoritative arena object snapshots. The
visual floor, decals, and corner art do not add gameplay collision, cover,
damage, movement cost, pickup state, or placement rules.
The Bevy combat presentation frame also emits directional actors, projectiles,
pickups, event effects, local/remote player markers, nameplates, health bars,
ammo/uses, weapon readiness, and down/revive state from authoritative snapshots
and gameplay events. These sprites and labels are renderer-owned presentation
metadata and do not add gameplay entities or network state.

The style is original to Block & Horde. Do not use, trace, copy, or recolor
original Boxhead assets, logos, names, UI, models, sprites, sounds, or protected
branding.

## Camera And Motion Feel

The game camera is top-down and fixed to a screen-aligned 2D view. Gameplay
remains a 2D Bevy simulation. The camera does not rotate during gameplay.
Local play frames the active player set: it uses a wide close-range zoom when
active local players are near each other and zooms out when they separate, while
keeping enough margin for incoming enemies, pickups, barrels, walls, entrances,
and pressure lanes to remain understandable on desktop and mobile viewports.

Camera shake is short, directional, and gameplay-weighted:

- pistol hits: no camera shake
- shotgun shots: small local kick
- grenade and barrel explosions: short screen shake with fast recovery
- player downed: brief impact pulse

Particles, flashes, and other transient effects are renderer polish. They do not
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
  breakable burst at the destroyed object without leaving debris behind.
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
  ring, bounded spark bursts, short impulse streaks toward affected objects, and
  bounded camera feedback scaled by the event radius.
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
  visible head, torso, weapon side, feet, and ground contact mark.
- The first sixteen active player slots use visually distinct player identity
  colors in the lobby and in combat. Later player slots may reuse those color
  families with deterministic shade variations.
- Player and enemy sprites use eight directional frames derived from
  authoritative aim, movement, or target direction: east, southeast, south,
  southwest, west, northwest, north, and northeast.
- Active players show compact in-world name, health, current weapon,
  ammo/status, and local-player markers above the character where relevant.
  This presentation is derived from host player state.
- Dense rooms keep overhead player information local to the actors. Focused
  players and same-computer P1-P16 markers keep priority first, nearby invited
  fighter names fill the remaining readable label budget, and crowded distant
  players keep their character presentation without forcing large global player
  panels into active play.
- Zombies, brutes, and runners share hostile color language. Brutes are wider,
  darker, and heavier; runners are smaller, warmer, and visually sharper so
  late-wave speed pressure is readable before contact.
- Pickups must be identifiable by shape as well as color and must read as
  oversized arcade objects sitting on the floor.
- Barrels must be visually distinct from crates because barrels explode. Crates,
  barrels, and walls use clear top and side cues in their sprite art.
- Projectiles and hit effects use contrast, scale, animation, layer ordering,
  and quick motion so bullets, shells, grenades, sparks, and burst effects read
  above the floor without becoming gameplay state.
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
- Active-play global HUD chrome stays minimal so hundreds of invited fighters
  and up to sixteen same-computer fighters can fit in combat. It may show
  room, wave, timer, focused local-player weapon state, and compact status
  indicators, but per-player state belongs above sprites.
- Room lobbies use one square-card roster before combat starts. Active fighters
  appear in the order they joined the fight and keep their P-number until they
  leave. When a fighter leaves, later fighters shift forward by one position.
  Open input cards do not show P badges. Invited fighters show a connected-client
  icon to the host instead of exposing their input setup. In the guest view,
  occupied host-computer fighters use a generic fighter icon instead of exposing
  the host's input setup. A guest sees compact local input choices before
  choosing an input, and the remaining choices stay visible after their selected
  input becomes active.
  The desktop page stays fixed to the viewport, and the roster itself scrolls
  when more fighters are present than fit on screen. Room status and actions stay
  compact. Unclaimed host-computer slots use compact control cards for keyboard,
  mouse, and joystick/gamepad controls with consistent icon-library glyphs for
  mouse, gamepad, and arrow controls.
- HUD weapon copy uses player terms such as ready, recovering, shells, and
  throws. It does not show tick counts, protocol fields, or networking details.

Runtime characters, enemies, breakables, pickups, projectiles, and effects are
2D sprite assets backed by generated source art, sprite sheets, and runtime
atlases. Character and enemy sprite anchors align with the simulation position,
preserve readable facing, and keep the weapon side visible. Player characters
carry chunky, readable equipped-weapon silhouettes; pistols, shotguns, and held
grenades may be oversized and simplified so the selected weapon reads at combat
zoom. Props and pickups use shape-first silhouettes rather than flat labels or
small decorative marks. Pickups and dropped weapon loot are intentionally
oversized arcade objects so they stay readable at combat zoom; this presentation
does not change pickup radius, pickup amounts, or inventory behavior. Sprite
frame selection, tint, scale, layer ordering, particles, and transient effects
are renderer presentation metadata and do not change simulation collision
bodies, damage, pickup radius, or multiplayer state.
Ammo pickups read as dark-cased ammo boxes with exposed brass rounds. Weapon
pickups read from their weapon silhouettes, with shotguns using a long
double-barrel profile and warm stock or pump accents. Grenade pickups, thrown
grenades, held grenades, and grenade indicators use oversized round bodies,
dark bands, pins, levers, fuses, or caps so they do not read as generic dark
spheres. Breakable crates and explosive barrels use chunky top faces, side trim,
and bright hazard accents where useful so each prop remains distinct
from pickups and enemies. Actors, enemy variants, props, and pickups use chunky
silhouette changes, visible top faces, side trim, and bold icon shapes instead
of small decorative detail that disappears at combat zoom.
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

The current generated runtime sprite pack is sourced from:

```text
assets/source/game/v1/generated/task-85.2/
```

The deterministic export path is:

```text
assets/source/game/v1/export-task-85-2-assets.mjs
```

That export writes transparent 64 by 64 PNG runtime sprites, a runtime contact
sheet, and a combat-scale preview used for visual review.

Directional actor source art and review evidence live under:

```text
assets/source/game/v1/generated/task-88/
```

The deterministic directional actor export path is:

```text
assets/source/game/v1/export-task-88-directional-actors.mjs
```

That export writes transparent 64 by 64 PNG actor direction frames, keeps
`player.host` and `player.guest` as explicit runtime aliases, and
generates contact-sheet plus combat-scale evidence for visual review.

## Asset Production Workflow

Production gameplay assets are original Block & Horde artwork. Source concepts
can be drawn directly or generated as reference images, but new or replaced
sprites, visual mockups, sprite sheets, and runtime visual source art are
generated with Codex image generation/imagegen. The task that creates or
integrates each generated asset must verify it visually at the target screen
size before accepting it. Committed runtime assets must have clear commercial-use
rights, stable orientation, game-scale readability, and project-owned
attribution records.

Actor candidates start from clean original concept and sprite direction sheets:
readable directional views, animation-state references where needed, transparent
backgrounds, consistent proportions, no baked floor effects, and no unrelated
canvas artifacts.

Runtime actors use eight committed directional frames per actor identity. Local
players P1-P16, host, guest, zombie, brute, and runner keep explicit runtime
aliases. Host and guest aliases intentionally share the P1 and P2 directional
source frames while remaining distinct names in the asset manifest.

Generated images are not runtime assets by default. They become committed
gameplay assets only after review, cleanup, atlas/sprite-sheet preparation,
manifest registration, game-scale readability checks, and attribution records.

Standard zombie runtime art uses original 2D sprite sheets. Its source-concept
proportions read as an oversized pale green cube-like head, dark torn shirt,
brown pants, heavy dark boots, forward arms, red eyes, and small damaged
patches. The renderer owns zombie idle, walk, attack, spawn, and defeat
animation state as presentation derived from authoritative enemy snapshots.
Specialized enemy variants such as brutes and runners use the same sprite-sheet
workflow with distinct silhouettes.

Generation services, background removers, textures, and source references with
non-commercial terms, incompatible territory restrictions, unclear output
rights, or protected third-party game identity are not used for production
assets unless a separate compatible license is recorded in the attribution
file.

## Presentation Contract

Enemy render facing is derived from simulation state. Enemies with a target face
their target player even when bullet or explosion pushback moves them away.
Enemies without a target use movement or knockback direction as the fallback
facing cue. Spawning enemies use host-owned spawn timing fields for warning
progress; the renderer does not invent its own spawn schedule.

Player and enemy actor sprites do not rotate to express facing. The renderer
selects the nearest committed directional actor frame. Projectiles, muzzle
flashes, sparks, rings, markers, and other rotation-owned presentation may still
rotate when their visual model requires it.

The Bevy-rendered game scene owns canvas setup, asset loading, layer/sort order,
sprite animation, camera transforms, culling, dense-room quality tiers,
transient effects, and cleanup. Presentation code uses committed image assets
for gameplay sprites, world markers, HUD icons, and UI overlays, but it does not
own gameplay-relevant state. Terrain tile selection, tile rotation, and floor
variation are renderer-owned presentation and do not create terrain collision,
movement cost, cover, damage, or pickup rules.

## License And Attribution

Committed visual and audio assets are project-owned Block & Horde artwork. They
do not include third-party art, original Boxhead assets, or protected branding.
Attribution and license records for runtime game assets are kept under
`assets/source/game/`.
