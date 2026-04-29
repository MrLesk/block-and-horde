# Block & Horde Visual Language

This document defines the first playable visual direction and asset workflow for
Block & Horde. Gameplay rules remain authoritative in [gameplay.md](gameplay.md)
and stack decisions remain authoritative in [stack.md](stack.md).

## Art Direction

Block & Horde uses a clean blocky 2.5D oblique style built from chunky raised
silhouettes, hard edges, and a small set of high-contrast team and threat
colors. Characters, weapons, pickups, and arena objects read as compact
physical pieces in an arena rather than flat tactical tokens.

The arena is dark neutral concrete with bright interactive objects. Players use
cool cooperative colors, enemies use sick greens and deep reds, pickups use
simple icon shapes on small raised blocks, and explosions use warm light with
sharp debris edges. The playable room uses the arena itself as the primary
surface, with the HUD floating over the combat space and local aim reticles
rendered from the current simulation aim and weapon state.

The style is original to Block & Horde. Do not use, trace, copy, or recolor
original Boxhead assets, logos, names, UI, sprites, or protected branding.

## Camera And Motion Feel

The game camera is orthographic and aligned to the arena grid. The renderer
presents the world as oblique 2.5D sprites, but gameplay remains a 2D Rapier
simulation. The camera does not rotate or pitch during gameplay. Local play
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

- Weapon-fired events create a short muzzle flash in the firing direction. The
  firing player can show a small bounded kick opposite the aim direction.
- The local player's selected weapon changes aim presentation from host snapshot
  data: pistol uses a tight guide and endpoint cue, shotgun adds a spread anchor
  plus spread pips, and grenades add a short throw arc, landing core, and faint
  blast-area marker.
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
- Player 1 and player 2 differ by body color and marker color.
- Player and enemy silhouettes are directional; the right side of each sprite is
  the forward side used by renderer rotation.
- Zombies, brutes, and runners share hostile color language. Brutes are wider,
  darker, and heavier; runners are smaller, warmer, and visually sharper so
  late-wave speed pressure is readable before contact.
- Pickups must be identifiable by shape as well as color and must read as
  raised objects sitting on the floor.
- Barrels must be visually distinct from crates because barrels explode. Crates,
  barrels, walls, and debris use visible top and side faces.
- Gameplay debris uses chunk rotation, warm neutral tint, and short motion so it
  reads as physical debris without looking like a pickup or enemy.
- Projectiles and hit effects use fake vertical offsets and small ground
  shadows so bullets, shells, grenades, sparks, and debris read above the floor
  without becoming gameplay state.
- Projectiles and hit effects must not hide enemy contact or player health.
- Explosion rings and impulse streaks must fade quickly enough that players can
  still read threats inside the blast area.
- Spawn warning markers must sit above entrance art but below active combat UI,
  and must leave the enemy silhouette readable as it emerges.
- Damage flashes and muzzle flashes must be short enough that silhouettes remain
  readable during dense combat.
- UI markers sit above gameplay art and use thin bright strokes.
- The combat HUD uses one minimal player panel per active player, anchored to
  the four screen corners. Player 1 is top-left, player 2 is top-right, player 3
  is bottom-left, and player 4 is bottom-right.
- Each player panel shows a character icon, a life bar, the current weapon icon,
  ammo/readiness, and revive progress only when relevant. HUD weapon copy uses
  player terms such as ready, recovering, shells, and throws. It does not show
  tick counts, protocol fields, or networking details.

Runtime character, enemy, breakable, pickup, projectile, effect, and gameplay UI
sprites use 64 by 64 transparent PNG files. Arena floor, wall, entrance, and
spawn marker assets remain SVG. World sprites are positioned with explicit
renderer anchors: characters and enemies use foot anchors, pickups and props use
low body anchors, and UI markers use center anchors. Y-depth sorting uses each
object's ground position so lower objects render in front of higher objects.
Ground shadows and fake height offsets are renderer presentation metadata and do
not change simulation collision bodies, damage, pickup radius, or multiplayer
state. Player and enemy runtime sprites are rendered larger than one world unit
so they remain readable at the current arena zoom.

## Asset Locations

Source assets live under:

```text
assets/source/game/v1/
```

Runtime assets served by Nuxt and Cloudflare Workers live under:

```text
public/assets/game/v1/
```

The runtime manifest lives at:

```text
public/assets/game/v1/manifest.json
```

The oblique source generator lives at:

```text
assets/source/game/v1/generate-oblique-sprites.mjs
```

Renderer-facing constants live at:

```text
app/game/assets/manifest.ts
```

Attribution and license notes live at:

```text
assets/source/game/ATTRIBUTION.md
```

## Naming Contract

Runtime files use lowercase kebab-case names inside category directories:

```text
public/assets/game/v1/<category>/<asset-name>.png
public/assets/game/v1/<category>/<asset-name>.svg
```

PixiJS aliases use dot-separated domain names:

```text
player.host
enemy.zombie
projectile.pistol-round
pickup.health
arena.wall-block
breakable.crate
effect.explosion-core
ui.aim-reticle
```

Renderer code should import aliases, bundle names, and the manifest path from
`app/game/assets/manifest.ts`. Do not scatter string paths to runtime assets
through the renderer.

Enemy render facing is derived from simulation state. Active enemies face their
movement intent, and idle enemies face their current target when a target exists.
Spawning enemies use host-owned spawn timing fields for warning progress; the
renderer does not invent its own spawn schedule.

## PixiJS Loading Contract

The first playable bundle is named `first-playable`. It contains players,
enemies, projectiles, pickups, arena objects, breakables, explosions, and UI
markers needed by the combat loop.

PixiJS should initialize assets from the manifest URL once:

```ts
import { Assets } from 'pixi.js'
import { GAME_ASSET_BUNDLES, GAME_ASSET_MANIFEST_PATH } from '~/game/assets/manifest'

await Assets.init({ manifest: GAME_ASSET_MANIFEST_PATH })
await Assets.loadBundle(GAME_ASSET_BUNDLES.firstPlayable)
```

The manifest uses PixiJS bundle entries with explicit parsers. Generated PNG
sprites use the `texture` parser. Remaining SVG arena assets use the `svg`
parser. Asset aliases and bundle names are the stable renderer contract.

## License And Attribution

The committed generated sprite board and cropped runtime PNG sprites are
project-owned Block & Horde artwork. They do not include third-party art,
original Boxhead assets, or protected branding. Attribution, generation prompts,
and license records for runtime game assets are kept under
`assets/source/game/`.
