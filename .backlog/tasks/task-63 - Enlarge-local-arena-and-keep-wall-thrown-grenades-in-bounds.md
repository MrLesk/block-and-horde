---
id: TASK-63
title: Enlarge local arena and keep wall-thrown grenades in bounds
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 20:51'
updated_date: '2026-05-06 20:55'
labels:
  - gameplay
  - simulation
dependencies: []
modified_files:
  - app/game/runtime/local-playable-match.ts
  - app/game/simulation/simulation-core.ts
  - tests/game-local-playable.test.ts
  - tests/game-rendering.test.ts
  - tests/game-weapons.test.ts
  - docs/gameplay.md
  - docs/simulation.md
priority: medium
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Expand the canonical local playable arena to about 35 by 35 world units and ensure grenades thrown next to outer walls bounce back into play instead of escaping past the wall. Keep gameplay logic host-owned in the simulation; do not change wave budgets or networking behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local playable arena outer walls define about 35 by 35 world units of playable interior space.
- [x] #2 Edge entrances remain centered on each side of the enlarged square arena.
- [x] #3 Render-frame expectations match the enlarged local arena bounds on desktop and mobile viewports.
- [x] #4 Grenades thrown next to a solid wall are kept in-bounds by authoritative simulation behavior and continue as fuse-driven bouncing projectiles instead of disappearing or escaping.
- [x] #5 Canonical gameplay/simulation docs describe the enlarged arena and grenade wall behavior.
- [x] #6 Targeted tests plus lint, typecheck, and unit tests pass locally or any limitation is explicitly reported.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by the user's direct request:
1. Update `createLocalPlayableSimulationConfig` so the canonical local arena uses about 35 by 35 playable world units, with square outer walls and centered entrances.
2. Update local playable and render-frame tests to assert the enlarged wall, entrance, and floor bounds.
3. Tighten grenade wall collision handling in `app/game/simulation/simulation-core.ts` so a grenade collision with a wall always reflects an outbound throw back toward play instead of preserving outward velocity.
4. Add a weapon simulation regression test for throwing a grenade next to a wall.
5. Update canonical gameplay/simulation docs for the 35 by 35 arena and fuse-driven grenade wall bounce behavior.
6. Run targeted tests, then lint/typecheck/full test validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the local arena expansion by moving the square wall centers from +/-13 to +/-18, increasing wall spans from 26 to 36, and moving centered entrances from +/-12.35 to +/-17.35. Implemented wall-specific grenade bounce by placing wall-hit grenades just outside the wall face opposite their current travel and flipping the wall-axis velocity component with the existing grenade damping. Added a corner throw regression covering the escape case. Validation passed: `bun test tests/game-weapons.test.ts`, `bun test tests/game-local-playable.test.ts tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Expanded the canonical local arena from about 25 by 25 to about 35 by 35 playable world units, with all four entrances still centered on their edges.
- Updated render/local-playable expectations and canonical docs for the enlarged arena.
- Changed grenade wall collisions so wall-thrown grenades bounce back into play and added a regression for corner throws near walls.

Validation:
- `bun test tests/game-weapons.test.ts`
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
