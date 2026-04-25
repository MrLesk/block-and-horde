---
id: TASK-28.4
title: Replace placeholder gameplay art with production sprites
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:52'
updated_date: '2026-04-25 22:28'
labels:
  - assets
  - rendering
  - visual-design
milestone: m-0
dependencies:
  - TASK-28.1
documentation:
  - AGENTS.md
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - public/assets/game/v1/manifest.json
  - app/game/assets/manifest.ts
  - app/game/rendering/render-frame.ts
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the placeholder-feeling gameplay art with a cohesive production sprite pass suitable for the top-down Block & Horde room. Use generated raster assets where they materially improve characters/enemies/effects, preserve the existing asset manifest pipeline, update source attribution, and keep rendering driven by simulation state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Players, enemy types, core breakables, pickups, projectiles, and effect assets read as cohesive production game sprites rather than placeholders.
- [x] #2 Generated assets are saved in the workspace, referenced from the canonical manifest, and have source prompts/attribution recorded under assets/source/game.
- [x] #3 Asset dimensions, anchors, and visual language remain compatible with the Pixi renderer and gameplay collision sizes.
- [x] #4 Focused asset/rendering tests cover manifest entries, file existence, and representative alias mapping.
- [x] #5 Canonical visual docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Pull this task forward by removing the TASK-28.3 dependency: the current user request prioritizes replacing placeholder visuals now, and any later fast enemy from TASK-28.3 can add its own asset when introduced.
2. Generate a cohesive top-down Block & Horde sprite board using the built-in image generation path, with project-owned source prompts recorded under assets/source/game.
3. Convert the generated visual direction into runtime-ready transparent PNG assets for current first-playable aliases: players, current enemies, breakables, pickups, projectiles, effects, and UI markers.
4. Update the Pixi asset manifest to load raster gameplay sprites with the texture parser while preserving the existing alias contract.
5. Update asset tests, rendering tests as needed, and canonical visual/attribution docs.
6. Run targeted asset/rendering tests plus lint, typecheck, full unit tests, whitespace check, and browser screenshot verification if the server is available.
7. Commit TASK-28.4 with only its task file, asset files, manifest/docs/tests, and any necessary rendering changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Generated a cohesive top-down sprite board using the built-in Codex image generation path, saved the source board and prompt notes under assets/source/game/v1/generated, and exported 64 by 64 transparent PNG runtime sprites for players, enemies, breakables, pickups, projectiles, effects, and UI markers.

Updated the first-playable PixiJS manifest so generated gameplay sprites load through the texture parser while remaining arena SVGs continue to use the svg parser. Asset aliases remain unchanged.

Updated visual-language and attribution docs plus asset tests. Validation passed: bun test tests/game-assets.test.ts tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check. Browser attachment for a live canvas screenshot was unavailable: the Browser plugin reported no active Codex browser pane, Chrome DevTools could not connect, and /game returned HTTP 200 from the running local Worker.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced placeholder-feeling first-playable gameplay art with generated project-owned PNG sprites for players, enemies, breakables, pickups, projectiles, effects, and gameplay UI markers. The generated source board and prompt notes are stored under assets/source/game/v1/generated, attribution documents the generation path, and the runtime manifest now loads these sprites with PixiJS texture parser entries while preserving the existing alias contract.

Updated docs/visual-language.md to make PNG gameplay sprites canonical alongside the remaining SVG arena assets, and strengthened tests/game-assets.test.ts to verify parser selection, manifest file existence, and the exact 64 by 64 PNG runtime asset set.

Validation passed: bun test tests/game-assets.test.ts tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check. Manual browser screenshot verification was attempted but unavailable from this runtime because the in-app browser bridge and Chrome DevTools endpoint could not attach; the running local Worker served /game with HTTP 200.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
