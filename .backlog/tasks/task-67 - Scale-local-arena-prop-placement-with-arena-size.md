---
id: TASK-67
title: Scale local arena prop placement with arena size
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 21:02'
updated_date: '2026-05-06 21:05'
labels:
  - gameplay
  - simulation
dependencies: []
modified_files:
  - app/game/runtime/local-playable-match.ts
  - tests/game-local-playable.test.ts
priority: medium
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update the canonical local playable arena layout so crates and related breakable props are positioned from the current playable arena bounds instead of remaining clustered around the old smaller arena footprint. Keep object IDs and counts stable, and do not introduce procedural randomness.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local playable crate positions are derived from arena layout bounds instead of fixed old small-arena coordinates.
- [x] #2 Breakable prop positions use the enlarged arena space while staying clear of the central spawn marker and outer walls.
- [x] #3 Existing object IDs and object counts remain stable for tests and snapshots.
- [x] #4 Focused tests assert the dynamic placement behavior and enlarged-space coverage.
- [x] #5 Relevant validation passes locally or any limitation is explicitly reported.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by the user's direct request:
1. Add local arena layout constants in `app/game/runtime/local-playable-match.ts` for wall center, wall thickness, playable half extent, and entrance inset.
2. Replace fixed crate/barrel coordinates with deterministic ratio-based `arenaPosition()` values derived from the playable half extent, preserving object IDs, counts, size, and solidity.
3. Update `tests/game-local-playable.test.ts` to assert the dynamic wall/entrance geometry and that crates/barrels occupy the enlarged outer lanes while staying away from the central spawn area and walls.
4. Run targeted local playable tests plus lint/typecheck/full tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented deterministic ratio-based arena prop placement in `createLocalPlayableSimulationConfig`. Crates and barrels now derive their positions from the current playable half extent, preserving IDs/counts while occupying the enlarged arena lanes and staying clear of the central spawn marker and outer walls. No canonical doc update was needed because this is implementation layout detail and the arena-size docs were already current. Validation passed: `bun test tests/game-local-playable.test.ts`, `bun test tests/game-local-playable.test.ts tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added local arena layout constants for wall center, thickness, span, playable half extent, and entrance position.
- Replaced old fixed crate/barrel coordinates with deterministic ratio-based positions derived from the playable arena bounds.
- Updated local playable tests to assert dynamic crate placement, bounds safety, central spawn clearance, and expanded-space coverage.

Validation:
- `bun test tests/game-local-playable.test.ts`
- `bun test tests/game-local-playable.test.ts tests/game-rendering.test.ts`
- `bun run lint`
- `bun run typecheck`
- `bun run test`
- `git diff --check`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
