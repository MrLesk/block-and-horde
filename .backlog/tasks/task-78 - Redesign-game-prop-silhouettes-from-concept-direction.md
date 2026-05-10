---
id: TASK-78
title: Redesign game prop silhouettes from concept direction
status: Done
assignee: []
created_date: '2026-05-10 13:30'
updated_date: '2026-05-10 13:39'
labels:
  - rendering
  - visual-design
dependencies: []
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
priority: medium
ordinal: 48000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the incremental pickup/weapon prop cleanup with a fresh procedural Three.js prop direction based on the approved generated mockup: chunky, toy-like, highly readable silhouettes for ammo, weapons, grenades, crates, barrels, and debris without changing gameplay state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Ammo, shotgun, pistol/weapon, grenade, crate, barrel, and debris visuals use stronger shape-first silhouettes inspired by the approved concept direction rather than the previous procedural shapes.
- [x] #2 Pickup, projectile, held weapon, and overhead indicator variants stay readable at combat scale without changing simulation behavior, pickup amounts, damage, collision, or multiplayer state.
- [x] #3 A prop preview sheet is regenerated after implementation so the redesigned set can be reviewed visually.
- [x] #4 Renderer tests, typecheck, unit tests, diff check, and changed-file lint pass locally; unrelated full-lint blockers are documented.
<!-- AC:END -->



## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Generated review artifacts at tmp/prop-preview-sheet-task-78.png, tmp/prop-preview-sheet-task-78.svg, and tmp/prop-preview-list-task-78.md.

Validation: bun test tests/game-rendering.test.ts passed; bun run typecheck passed; bun run test passed; git diff --check passed; targeted eslint on app/game/rendering/three-renderer.ts and tests/game-rendering.test.ts passed. Full bun run lint is blocked by unrelated generated WASM glue in app/game/core/generated/block_and_horde_core.js from concurrent Rust/WASM work.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Redesigned the procedural prop family around the approved mockup direction: pickups now use raised toy-like bases with stronger ammo, shotgun, and grenade silhouettes; held weapons, projectile grenades, HUD indicators, crates, barrels, and debris received matching shape-first geometry and hazard/material accents. Updated visual-language documentation and renderer regression tests for the new silhouette details. Generated a fresh prop preview sheet under tmp/prop-preview-sheet-task-78.png. Validation passed for renderer tests, typecheck, full tests, diff check, and targeted eslint; full lint is blocked by unrelated generated WASM glue from concurrent work.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
