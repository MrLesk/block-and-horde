---
id: TASK-64
title: Keep enemies pursuing players behind solid objects
status: Done
assignee:
  - Codex
created_date: '2026-05-06 20:51'
updated_date: '2026-05-06 20:55'
labels:
  - bug
  - simulation
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/simulation.md
modified_files:
  - app/game/simulation/simulation-core.ts
  - tests/game-enemies.test.ts
  - docs/gameplay.md
  - docs/simulation.md
  - >-
    .backlog/tasks/task-64 -
    Keep-enemies-pursuing-players-behind-solid-objects.md
priority: medium
ordinal: 32000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Enemies should not lose a valid alive player just because a crate, wall, barrel, or other solid arena object blocks the direct line between them. Solid objects still block movement through physics, but they should not make the player untargetable.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Enemies choose a valid alive player even when an intact solid arena object blocks the direct line between enemy and player.
- [x] #2 A crate between an enemy and the player does not clear the enemy target or freeze enemy movement.
- [x] #3 Canonical enemy documentation describes target selection separately from solid-object collision and steering.
- [x] #4 Relevant simulation tests cover blocked-line pursuit and pass locally.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Change enemy target selection in `app/game/simulation/simulation-core.ts` from direct-route reachability to nearest alive player selection.
2. Preserve existing Rapier collision and local solid-object slide steering for movement around crates, walls, barrels, and gameplay debris.
3. Update `tests/game-enemies.test.ts` to cover blocked-line pursuit so a solid object between enemy and player does not clear `targetPlayerId` or freeze movement.
4. Update `docs/gameplay.md` and `docs/simulation.md` to describe target selection separately from solid-object collision/steering.
5. Run targeted enemy simulation tests, then lint, typecheck, and the unit test suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Created from reported bug: standing behind a crate makes zombies lose the player because target eligibility currently depends on a direct unobstructed segment. Scoped as a bounded simulation/docs/test fix, not a full global navigation refactor.

Validation results: `bun run test tests/game-enemies.test.ts` passed 9 tests; `bun run typecheck` passed; `bun run test` passed 18 files / 142 tests. `bun run lint` is blocked by an unrelated dirty-worktree grenade change in `app/game/simulation/simulation-core.ts` (`GRENADE_WALL_BOUNCE_CLEARANCE` reported unused by ESLint), so lint limitation is documented instead of changed in this task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Changed enemy targeting so active enemies choose the nearest alive player without treating crates, walls, barrels, or other solid arena objects as line-of-sight blockers. Solid objects still participate in Rapier collision and the existing local slide steering.

Updated enemy simulation coverage for blocked-line pursuit, including the reported crate-between-player-and-zombie case, and revised canonical gameplay/simulation docs so targeting is separated from movement obstruction.

Validation: targeted enemy tests pass, typecheck passes, and the full Vitest suite passes. Lint is blocked by an unrelated existing grenade-work unused variable in the dirty worktree and is documented in implementation notes.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
