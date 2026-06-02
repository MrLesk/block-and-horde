---
id: TASK-105
title: Upgrade arena presentation and buildable defenses
status: In Progress
assignee: []
created_date: '2026-06-02 18:09'
updated_date: '2026-06-02 18:42'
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
  - app/game/simulation/types.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - app/game/assets/manifest.ts
  - public/assets/game/v1/manifest.json
  - game-bevy/src/lib.rs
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
- [ ] #4 Generated or replaced raster assets are committed under the project asset tree, referenced from the manifest, and documented with source/attribution context.
- [ ] #5 Canonical docs describe the current Bevy/Pixi arena, breakable, buildable, and asset model without obsolete debris rules.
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
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
