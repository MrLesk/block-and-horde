---
id: TASK-105.3
title: Render multi-tile arena terrain
status: Done
assignee:
  - Codex
created_date: '2026-06-02 18:10'
updated_date: '2026-06-02 18:42'
labels:
  - rendering
  - assets
  - arena
dependencies: []
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
modified_files:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - app/game/assets/manifest.ts
  - public/assets/game/v1/manifest.json
  - assets/source/game/v1/generate-terrain-tile-variants.mjs
  - public/assets/game/v1/arena/floor-tile-cracked.png
  - public/assets/game/v1/arena/floor-tile-scorched.png
  - public/assets/game/v1/arena/floor-tile-worn.png
  - app/game/rendering/render-frame.ts
  - tests/game-rendering.test.ts
  - tests/game-assets.test.ts
parent_task_id: TASK-105
priority: medium
ordinal: 120000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the single repeated arena floor treatment with a richer deterministic tile-based terrain presentation. The terrain should use multiple tile variants so the arena reads as a real playable place while remaining presentation-only unless future docs define gameplay terrain effects.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The renderer builds a deterministic terrain tile grid covering the playable arena without changing authoritative gameplay state.
- [x] #2 The asset manifest exposes multiple terrain tile variants committed under public/assets/game/v1.
- [x] #3 Terrain variation is stable across frames and rooms, with no per-frame random layout churn.
- [x] #4 Existing arena objects, players, pickups, projectiles, and effects still render with correct depth over the terrain.
- [x] #5 Docs describe terrain as presentation-only unless a gameplay terrain rule is explicitly introduced.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect existing render-frame terrain/floor entity generation, Pixi renderer scene layering, and asset alias/manifest conventions.
2. Add multiple committed terrain tile assets and manifest aliases under `public/assets/game/v1`.
3. Generate a deterministic presentation-only tile grid in the renderer-facing frame using match-stable coordinates and tile variant selection.
4. Render terrain tiles below arena objects, actors, pickups, projectiles, and effects without changing Bevy/simulation snapshots.
5. Update visual/simulation/stack docs and focused rendering/asset tests; then run required validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented deterministic presentation-only terrain tiles: the render frame now emits a fixed 14x14 grid for the 35x35 playable arena, selecting floor variant aliases and rotations from stable tile coordinates. The grid is renderer-owned and stays below arena objects, actors, pickups, projectiles, UI, and effects. Added a Sharp-based source generator for three floor tile variant PNGs derived from the existing project floor asset.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the single stretched arena floor sprite with a deterministic multi-tile terrain grid. The renderer now emits 196 ground-layer `arena-floor` entities covering the 35x35 playable interior, using stable coordinate-based variant and rotation selection so the layout does not churn between frames. Terrain entities stay below world objects and remain presentation-only.

Added explicit terrain tile aliases, generated three committed floor variants (`cracked`, `scorched`, and `worn`) under `public/assets/game/v1/arena`, and added the source generator under `assets/source/game/v1`. Updated the runtime manifest, asset alias map, rendering tests, asset tests, and canonical docs to describe terrain as PixiJS presentation that does not affect Bevy gameplay state.

Validation passed: `bunx vitest run tests/game-rendering.test.ts tests/game-assets.test.ts`; `bun run typecheck`; `bun run lint`; `bun run test`; `bun run format:check`.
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
