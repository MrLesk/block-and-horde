---
id: TASK-105.4
title: Generate and integrate polished arena assets
status: Done
assignee:
  - Codex
created_date: '2026-06-02 18:10'
updated_date: '2026-06-02 18:51'
labels:
  - assets
  - imagegen
  - arena
dependencies: []
documentation:
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
modified_files:
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - assets/source/game/v1/export-task-105-4-arena-assets.mjs
  - assets/source/game/v1/generated/task-105.4/arena-source-sheet.png
  - assets/source/game/v1/generated/task-105.4/prompt.md
  - app/game/assets/manifest.ts
  - app/game/rendering/render-frame.ts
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
  - tests/game-rendering.test.ts
parent_task_id: TASK-105
priority: medium
ordinal: 121000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use the image generation workflow to produce polished raster arena assets for terrain tiles, doors/entrances, walls, barrels, crates, and related arena props. Final assets must be saved into the project asset tree, referenced by the manifest, and aligned with the current top-down sprite visual language.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Generated terrain, entrance/door, wall, barrel, crate, and arena prop assets are committed under the project asset tree and not left under the Codex generated-images directory.
- [x] #2 The asset manifest and TypeScript asset aliases reference the final runtime assets without obsolete debris entries.
- [x] #3 Generated asset prompts and source/attribution context are recorded in the existing source asset documentation area.
- [x] #4 Asset tests verify referenced files exist and meet the expected PNG/runtime asset constraints.
- [x] #5 The game scene renders the new assets without broken aliases or missing textures.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Generate a polished arena asset source sheet with image generation for concrete terrain, entrances/doors, walls, barrels, crates, and arena prop details in the current top-down blocky sprite style.
2. Move the generated source image into `assets/source/game/v1/generated/task-105.4`, record the prompt/source context, and derive runtime PNG assets under `public/assets/game/v1`.
3. Update the manifest/asset aliases only for runtime assets that change or are added, avoiding obsolete debris entries.
4. Verify assets visually and with asset/rendering tests, update canonical visual-language and attribution docs, then run required validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Generated a polished arena source sheet with Codex built-in image generation/imagegen, copied it into the project source asset tree, and extracted runtime PNGs with a deterministic Sharp script. Runtime assets now include refreshed concrete floor variants, wall/corner/entrance/spawn art, crate/barrel art, buildable wall and placed-barrel assets, floor decals, and compact arena markers. Renderer mapping uses buildable-specific assets for Bevy-placed wall/barrel ids.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Generated and integrated a polished arena asset pack from the imagegen workflow. The generated source sheet and prompt are committed under `assets/source/game/v1/generated/task-105.4`, with deterministic local export through `assets/source/game/v1/export-task-105-4-arena-assets.mjs`.

Refreshed runtime PNGs for terrain tiles, wall/corner blocks, entrance gate, spawn marker, crate, explosive barrel, floor decals, and arena markers. Added buildable-specific `arena.buildable-wall` and `breakable.placed-barrel` aliases and mapped Bevy-placed wall/barrel ids to those assets in the renderer. Updated visual-language and attribution docs so source context and rights are recorded, and confirmed there are no obsolete debris manifest aliases.

Validation passed: `bunx vitest run tests/game-assets.test.ts tests/game-rendering.test.ts`; `bun run typecheck`; `bun run lint`; `bun run test`; `bun run format:check`.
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
