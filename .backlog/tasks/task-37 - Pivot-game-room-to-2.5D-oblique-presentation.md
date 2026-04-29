---
id: TASK-37
title: Pivot game room to 2.5D oblique presentation
status: Done
assignee:
  - Codex
created_date: '2026-04-29 17:08'
updated_date: '2026-04-29 17:24'
labels:
  - gameplay
  - rendering
  - assets
  - docs
dependencies: []
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/gameplay.md
modified_files:
  - docs/stack.md
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - assets/source/game/v1/generate-oblique-sprites.mjs
  - assets/source/game/v1/oblique
  - app/game/assets/manifest.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - app/game/rendering/types.ts
  - public/assets/game/v1/manifest.json
  - public/assets/game/v1
  - tests/game-rendering.test.ts
  - tests/game-assets.test.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update the current playable game room so it reads like an original 2.5D arena shooter: gameplay remains host-owned 2D Rapier simulation, while PixiJS presents characters, enemies, props, bullets, and effects as oblique sprites with foot anchors, y-sorted depth, ground shadows, and fake height. The work must preserve the existing local and online runtime model and avoid introducing real 3D gameplay or compatibility fallback paths.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Canonical docs describe PixiJS 2.5D oblique presentation as the current visual model while preserving 2D simulation and host authority.
- [x] #2 Renderer positions player, enemy, prop, projectile, pickup, and effect presentation with foot-anchor/y-depth rules so lower world objects render in front of higher objects.
- [x] #3 Characters, enemies, breakables, barrels, walls, pickups, weapon cues, bullets, and explosions visually read as polished 2.5D game assets rather than flat placeholder top-down tokens.
- [x] #4 Existing gameplay, local multiplayer, HUD, input, physics, networking contracts, and asset manifest behavior continue to pass automated tests.
- [x] #5 Relevant rendering/assets tests cover the 2.5D presentation contracts, including ordering or anchor metadata where practical.
- [x] #6 Documentation, linting, typechecking, and unit tests are updated and verified before the task is completed.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update docs/stack.md and docs/visual-language.md so the canonical renderer model is PixiJS 2.5D oblique presentation over unchanged 2D host-owned simulation.
2. Extend render entity presentation metadata with foot anchors and optional fake height/shadow data; keep these renderer-only and derived from snapshots/events.
3. Update buildGameRenderFrame to apply foot-anchor/y-depth rules for players, enemies, props, pickups, projectiles, UI cues, and effects, including ground-shadow entities where useful.
4. Update GamePixiRenderer sprite sync to honor per-entity anchors and fake height while preserving existing layer containers and asset loading.
5. Replace runtime gameplay sprites with a deterministic original oblique source generator and generated 64x64 PNG/SVG assets; add a ground-shadow asset and manifest alias.
6. Update rendering/assets tests for anchor/depth/shadow contracts and asset manifest coverage, then run targeted tests plus lint, typecheck, full test suite, and git diff checks before finalizing TASK-37.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Created after the user approved the PixiJS 2.5D direction. Scope is a focused presentation pivot: keep 2D host-owned simulation, update docs/rendering/assets/tests so the playable room reads as oblique 2.5D.

Implemented the 2.5D Pixi presentation pivot with renderer-only foot anchors, ground-shadow entities, fake projectile/effect height offsets, and unified y-depth sorting. Replaced runtime gameplay art through deterministic original oblique SVG source exports converted to 64x64 PNGs, including a new effect.ground-shadow manifest asset. Validation passed: bun test tests/game-rendering.test.ts tests/game-assets.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check. Local /game returned HTTP 200. Chrome DevTools bridge was unavailable, so live canvas inspection through that connector could not be performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Pivoted the playable game room to a PixiJS 2.5D oblique presentation while keeping the simulation and multiplayer model unchanged. Renderer entities now support explicit anchors and fake height offsets; buildGameRenderFrame derives foot anchors, ground shadows, projectile/effect lift, and unified y-depth sorting from host snapshots and render events. The runtime asset manifest now includes effect.ground-shadow, and gameplay sprites/arena SVGs were regenerated from deterministic original oblique source assets under assets/source/game/v1/oblique.

Canonical docs now describe the 2.5D visual model, renderer-only anchors/shadows/height, and the source asset generator. Tests cover the new anchor, shadow, fake-height, and y-depth contracts plus manifest/source asset coverage.

Validation passed: bun test tests/game-rendering.test.ts tests/game-assets.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check. Local /game returned HTTP 200. Chrome DevTools bridge was unavailable, so live canvas inspection through that connector could not be performed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
