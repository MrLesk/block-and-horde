---
id: TASK-90
title: Fix actor facing direction selection in gameplay
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-14 14:19'
updated_date: '2026-05-14 15:29'
labels:
  - gameplay
  - rendering
  - bug
dependencies: []
modified_files:
  - assets/source/game/v1/generated/task-88/prompts.md
  - assets/source/game/v1/generated/task-88/review.md
  - assets/source/game/v1/generated/task-88/source-player-p01-p04.png
  - assets/source/game/v1/generated/task-88/source-player-p09-p12.png
  - assets/source/game/v1/generated/task-88/source-enemies.png
  - >-
    assets/source/game/v1/generated/task-88/task-88-directional-actor-contact-sheet.png
  - >-
    assets/source/game/v1/generated/task-88/task-88-combat-scale-directional-preview.png
  - public/assets/game/v1/characters/
  - tests/game-assets.test.ts
  - tests/game-local-playable.test.ts
  - tests/game-rendering.test.ts
priority: high
ordinal: 58000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Actors must visibly face the direction implied by gameplay input or target movement. Player and enemy sprites should select the correct directional frame for all eight compass directions and must not rely on rotating east/south-looking artwork. This is follow-up quality work for the 2D directional sprite implementation in TASK-88.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player actors render the correct directional sprite for north, northeast, east, southeast, south, southwest, west, and northwest gameplay-facing vectors.
- [x] #2 Keyboard, mouse, and gamepad input paths preserve the intended player facing direction through simulation state into the render frame.
- [x] #3 Enemy actors render the correct directional sprite from their target, movement, or knockback vectors using the same coordinate convention as players.
- [x] #4 Runtime actor rendering keeps sprite rotation at zero; facing is expressed by directional sprite selection rather than display-object rotation.
- [x] #5 Focused automated tests cover all eight player-facing directions and at least one enemy-facing path that previously could collapse to east/south.
- [x] #6 Local validation for the changed area passes, including targeted tests plus the repository-required lint, typecheck, and unit test commands, or any blocked command is explicitly recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved implementation plan:
1. Treat the bug as asset-direction QA plus test hardening. The runtime/simulation/render code already preserves signed vectors and keeps player/enemy rotations at zero, but TASK-88 source boards contain mislabeled or visually duplicated directions.
2. Use the image generation workflow to replace only the defective directional source boards first: `assets/source/game/v1/generated/task-88/source-player-p01-p04.png`, `assets/source/game/v1/generated/task-88/source-player-p09-p12.png`, and `assets/source/game/v1/generated/task-88/source-enemies.png`. Keep the canonical column order `east, southeast, south, southwest, west, northwest, north, northeast` and require clear front/back/left/right/diagonal silhouettes. If visual review still shows inconsistent direction language, regenerate all directional actor boards rather than accepting mixed-quality art.
3. Run `bun assets/source/game/v1/export-task-88-directional-actors.mjs` so runtime PNGs, manifest entries, contact sheet, and combat preview are regenerated deterministically from the accepted source boards.
4. Visually inspect the regenerated contact sheet and combat-scale preview before considering the asset work complete. Do not accept imagegen output without checking that north/south and east/west read correctly at runtime scale.
5. Add focused tests in `tests/game-rendering.test.ts` covering all eight player-facing vectors and enemy target/movement/knockback directional frame selection. Preserve the contract that player/enemy render rotations remain zero.
6. Add or adjust focused asset regression coverage in `tests/game-assets.test.ts` where practical so obviously duplicated east/west or inverted north/south actor art is harder to reintroduce.
7. Run targeted validation first, then repository-required lint, typecheck, unit tests, and format/whitespace checks. Record any blocked validation explicitly before handoff.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery: existing render/simulation code preserves signed aim vectors and keeps actor rotations at zero. The generated TASK-88 source boards are the likely defect: P1-P4 west/north frames visibly duplicate east/north-like artwork, and some enemy north/south columns appear mislabeled or visually inverted. The fix should treat this as asset-direction QA plus focused tests, not only code quantization.

Approved worker plan with one amendment: replace only defective source boards first, regenerate all directional actor boards only if visual QA still shows inconsistent direction language. Implementation should be done by a worker; parent will review before finalizing.

Implementation started under the approved TASK-90 plan. Scope is limited to replacing `source-player-p01-p04.png`, `source-player-p09-p12.png`, and `source-enemies.png` first, then exporting runtime assets and adding focused tests. Pre-change worktree contains untracked Backlog files for TASK-89 and TASK-90; no unrelated changes will be reverted or staged.

Built-in image generation produced usable first-pass replacement boards for P1-P4 and P9-P12 after visual inspection: east/west oppose each other, north reads as back/up, south reads as front/down, and diagonals are distinct. The first enemy board was rejected because east/west facing did not clearly oppose each other, so the enemy source board is being regenerated before workspace asset replacement.

Implementation completed for parent review without marking Done or committing. Replaced the approved defective source boards only, regenerated runtime actor assets with `bun assets/source/game/v1/export-task-88-directional-actors.mjs`, and parent QA confirmed the contact sheet now has clear P1-P4/P9-P12 east-west opposition, player north/back and south/front readability, and corrected enemy north/south language.

Added focused render tests covering all eight player-facing vectors, enemy target/movement/knockback directional asset selection, and zero actor rotation. Added robust asset tests for exact removable chroma-key source edges and broad east-west/north-south visual cues without brittle pixel snapshots.

Closed the remaining input-path gap with a compact local playable integration test proving keyboard, mouse, and gamepad facing survive through runtime input, simulation aimDirection, and render-frame directional asset alias selection. Validation passed: `bunx vitest run tests/game-local-playable.test.ts tests/game-rendering.test.ts tests/game-assets.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.

Cleanup after review: reverted the out-of-scope `assets/source/game/v1/export-task-88-directional-actors.mjs` component-filter algorithm change with `apply_patch`. Re-ran `bun assets/source/game/v1/export-task-88-directional-actors.mjs` using the accepted TASK-90 source boards; the exporter script now has no diff, and the unintended `player-p08-west.png` and `player-p13-north.png` runtime diffs are gone.

Contact sheet visual QA was rechecked after the exporter revert and still passes: P1-P4 and P9-P12 retain clear east/west opposition, north reads back/up, south reads front/down, and enemy north/south remain corrected.

Updated TASK-88 generated asset documentation for the TASK-90 replacement pass in `assets/source/game/v1/generated/task-88/review.md` and `prompts.md`, including replaced boards, reason for replacement, prompt constraints, accepted generated outputs, and the rejected first enemy candidate.

Adjusted the existing runtime actor debris test to match the original exporter contract: nearby detached actor components within the exporter’s 4 px component distance are allowed, while distant detached chroma-key debris is still rejected. Validation passed after cleanup: `bunx vitest run tests/game-local-playable.test.ts tests/game-rendering.test.ts tests/game-assets.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed actor facing by replacing the defective TASK-88 directional source boards for P1-P4, P9-P12, and enemies with verified image-generated boards. Re-exported runtime actor PNGs and refreshed contact-sheet/combat-scale visual evidence. Added regression coverage for all eight player render directions, enemy target/movement/knockback facing, zero actor rotation, keyboard/mouse/gamepad input-to-render facing, chroma-key source edges, and broad visual direction cues. Validation passed locally: `bun assets/source/game/v1/export-task-88-directional-actors.mjs`, `bunx vitest run tests/game-local-playable.test.ts tests/game-rendering.test.ts tests/game-assets.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
- [x] #7 Backlog plan, notes, acceptance criteria, and final summary are updated to match the implemented fix.
<!-- DOD:END -->
