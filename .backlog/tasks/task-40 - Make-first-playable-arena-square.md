---
id: TASK-40
title: Make first playable arena square
status: Done
assignee:
  - Codex
created_date: '2026-04-29 21:06'
updated_date: '2026-04-29 21:19'
labels:
  - gameplay
  - simulation
dependencies: []
modified_files:
  - app/game/runtime/local-playable-match.ts
  - tests/game-local-playable.test.ts
  - tests/game-rendering.test.ts
  - docs/gameplay.md
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Change the canonical first playable `/game` arena from a wide rectangle to a square arena so simulation collision bounds, enemy entrances, render framing, and documentation all describe the same level shape.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local playable arena outer walls define square playable space instead of a wide rectangle.
- [x] #2 Edge entrances remain centered on each side of the square arena.
- [x] #3 Render-frame tests expect square arena floor bounds for the local playable room.
- [x] #4 Canonical gameplay docs describe the first playable arena as square.
- [x] #5 Targeted tests and project validation pass.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by the user's direct request:
1. Update `createLocalPlayableSimulationConfig` so the first playable arena uses square outer walls and centered edge entrances on all four sides.
2. Update local playable and render-frame tests to assert the square wall/entrance geometry and square floor bounds.
3. Update `docs/gameplay.md` to describe the first playable arena as square.
4. Run targeted tests, then lint/typecheck/full test validation, and commit the task with its code/docs changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Changed the local playable arena from a 25 by 15 interior to a 25 by 25 square interior by moving north/south walls and entrances to +/-13 and +/-12.35, and extending east/west walls to 26 world units. Updated local playable tests, render floor bounds, and gameplay docs. Browser QA later confirmed `/game` reaches FIGHTING / WAVE 1 with the updated scene.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Changed the canonical local `/game` arena to a square 25 by 25 world-unit interior.
- Kept all four entrances centered on their arena edges.
- Updated gameplay docs and local/rendering tests for the new square bounds.

Validation:
- `bun test tests/game-local-playable.test.ts tests/game-rendering.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `git diff --check`
- Browser QA at `http://127.0.0.1:8787/game` with screenshot `tmp/task-42-square-no-crosshairs-weapon.png`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
