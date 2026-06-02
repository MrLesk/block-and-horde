---
id: TASK-105
title: Upgrade arena presentation and buildable defenses
status: Done
assignee: []
created_date: '2026-06-02 18:09'
updated_date: '2026-06-02 18:52'
labels:
  - gameplay
  - assets
  - arena
dependencies: []
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/gameplay.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
modified_files:
  - docs/stack.md
  - docs/simulation.md
  - docs/gameplay.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - assets/source/game/v1/export-task-105-4-arena-assets.mjs
  - assets/source/game/v1/generate-terrain-tile-variants.mjs
  - assets/source/game/v1/generated/task-105.4/arena-source-sheet.png
  - assets/source/game/v1/generated/task-105.4/prompt.md
  - app/game/simulation/types.ts
  - app/game/runtime/types.ts
  - app/components/game/runtime/online-guest-prediction.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/rendering/render-frame.ts
  - app/game/assets/manifest.ts
  - public/assets/game/v1/manifest.json
  - public/assets/game/v1/arena/floor-tile.png
  - public/assets/game/v1/arena/floor-tile-cracked.png
  - public/assets/game/v1/arena/floor-tile-worn.png
  - public/assets/game/v1/arena/floor-tile-scorched.png
  - public/assets/game/v1/arena/wall-block.png
  - public/assets/game/v1/arena/wall-corner.png
  - public/assets/game/v1/arena/buildable-wall.png
  - public/assets/game/v1/arena/entrance-marker.png
  - public/assets/game/v1/arena/spawn-marker.png
  - public/assets/game/v1/arena/floor-crack.png
  - public/assets/game/v1/arena/scorch-mark.png
  - public/assets/game/v1/breakables/crate.png
  - public/assets/game/v1/breakables/barrel.png
  - public/assets/game/v1/breakables/placed-barrel.png
  - public/assets/game/v1/ui/objective-arrow.png
  - public/assets/game/v1/ui/danger-marker.png
  - game-bevy/src/lib.rs
  - tests/helpers/simulation-fixtures.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
  - tests/game-hud.test.ts
  - tests/game-runtime.test.ts
  - tests/game-rendering.test.ts
  - tests/game-assets.test.ts
priority: high
ordinal: 117000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bring Block & Horde closer to the requested arena direction: Bevy-owned gameplay state for arena interactions, a richer tile-based arena presentation, polished generated raster assets, no persistent gameplay debris, and player-placeable wall and barrel defenses. The current canonical stack keeps Bevy as the headless gameplay authority and PixiJS as the renderer; changing to Bevy-rendered presentation would require an explicit stack-doc decision before implementation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Persistent gameplay debris is removed from the authoritative simulation contract and canonical docs.
- [x] #2 Players can place wall and barrel defenses through a weapon-like gameplay flow owned by the active Bevy authority.
- [x] #3 The arena renderer presents a tile-based floor with multiple terrain tile variants instead of a single repeated floor treatment.
- [x] #4 Generated or replaced raster assets are committed under the project asset tree, referenced from the manifest, and documented with source/attribution context.
- [x] #5 Canonical docs describe the current Bevy/Pixi arena, breakable, buildable, and asset model without obsolete debris rules.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Overall sequencing:
1. Remove persistent gameplay debris from the authoritative simulation and docs first. This keeps the arena-object contract focused on walls, crates, barrels, entrances, spawn markers, projectiles, pickups, players, and enemies.
2. Add player-placeable walls and barrels through a weapon-like Bevy-owned gameplay flow after the no-debris contract is clean.
3. Add deterministic multi-tile terrain presentation in the Pixi renderer without changing gameplay authority.
4. Use the image generation workflow to replace/polish terrain, doors/entrances, walls, barrels, crates, and related runtime assets under the project asset tree.

Architecture note: docs/stack.md currently defines Bevy as the browser gameplay authority and PixiJS as the renderer. A full switch to Bevy-rendered presentation is a separate stack decision and is not silently included in these subtasks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-105.1 completed the debris-removal slice: persistent gameplay debris was removed from the authoritative simulation contract, renderer expectations, diagnostics, docs, manifest references, and tests. Remaining subtasks cover buildable walls/barrels, tile-based terrain, and generated asset integration.

TASK-105.2 completed the buildable-defense slice: wall and barrel are finite-use weapon-like slots owned by the Bevy authority, with host-side placement validation and snapshot-rendered arena objects. Terrain tile variants and generated asset polish remain open in TASK-105.3 and TASK-105.4.

TASK-105.3 completed the multi-tile terrain slice: the Pixi render frame now emits a deterministic 14x14 terrain grid over the playable arena using multiple committed floor tile variants. Generated asset polish for the broader arena asset set remains open in TASK-105.4.

TASK-105.4 completed the generated arena asset slice: imagegen source, prompt record, deterministic export script, runtime PNGs, manifest aliases, renderer mapping, visual docs, and attribution are now in place. All child subtasks are done; validation passed across focused tests, typecheck, lint, full tests, and format checks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the arena presentation and buildable-defense upgrade across all four subtasks. Persistent gameplay debris was removed from the authoritative simulation/docs contract; wall and barrel buildables were added as finite-use Bevy-owned weapon-like slots; the Pixi render frame now uses a deterministic multi-tile terrain grid; and the arena asset family was refreshed through the imagegen workflow with committed source/prompt records and runtime PNG exports.

The current architecture remains aligned with canonical stack docs: Bevy owns gameplay authority and PixiJS owns presentation. Generated/replaced arena assets are committed under the project tree, referenced from the manifest, documented in source attribution, and covered by asset/rendering tests. Obsolete debris runtime aliases are absent.

Validation passed during the completed subtasks: `bun run build:game-bevy`; `bun run check:game-bevy`; `bun run test:game-bevy`; focused Vitest coverage for Bevy adapter/WASM/runtime/HUD/rendering/assets; `bun run typecheck`; `bun run lint`; `bun run test`; `bun run format:check`; `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
