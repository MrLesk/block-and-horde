# Block & Horde Visual Language

This document defines the first playable visual direction and asset workflow for
Block & Horde. Gameplay rules remain authoritative in [gameplay.md](gameplay.md)
and stack decisions remain authoritative in [stack.md](stack.md).

## Art Direction

Block & Horde uses a clean blocky top-down style built from chunky silhouettes,
hard edges, and a small set of high-contrast team and threat colors. Characters,
weapons, pickups, and arena objects read as compact tactical tokens rather than
realistic bodies.

The arena is dark neutral concrete with bright interactive objects. Players use
cool cooperative colors, enemies use sick greens and deep reds, pickups use
simple icon shapes, and explosions use warm light with sharp debris edges.

The style is original to Block & Horde. Do not use, trace, copy, or recolor
original Boxhead assets, logos, names, UI, sprites, or protected branding.

## Camera And Motion Feel

The game camera is orthographic, top-down, and aligned to the arena grid. The
camera does not rotate or pitch during gameplay. It follows the active play area
with enough margin to keep incoming enemies, pickups, and barrels readable. The
larger local arena is allowed to zoom below full scale so the walls, entrances,
and pressure lanes remain understandable on desktop and mobile viewports.

Camera shake is short, directional, and gameplay-weighted:

- pistol hits: no camera shake
- shotgun shots: small local kick
- grenade and barrel explosions: short screen shake with fast recovery
- player downed: brief impact pulse

Particles, flashes, and lighting-style effects are renderer polish. They do not
drive gameplay state.

## Readability Rules

Every gameplay object must remain identifiable at combat scale.

- Player silhouettes are wider and cleaner than enemy silhouettes.
- Player 1 and player 2 differ by body color and marker color.
- Zombies and brutes share hostile color language, but brutes are wider, darker,
  and heavier.
- Pickups must be identifiable by shape as well as color.
- Barrels must be visually distinct from crates because barrels explode.
- Projectiles and hit effects must not hide enemy contact or player health.
- UI markers sit above gameplay art and use thin bright strokes.

Runtime character, enemy, breakable, pickup, projectile, effect, and gameplay UI
sprites use 64 by 64 transparent PNG files. Arena floor, wall, entrance, and
spawn marker assets remain SVG. The visual center of each asset is the gameplay
position. Renderer tasks should anchor sprites at their center unless a specific
UI marker states otherwise.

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
