---
id: TASK-28.7
title: Tune combat readability and base zombie pacing
status: Done
assignee:
  - Codex
created_date: '2026-04-25 22:40'
updated_date: '2026-04-25 22:42'
labels:
  - gameplay
  - rendering
  - simulation
  - visual-design
milestone: m-0
dependencies:
  - TASK-28.2
  - TASK-28.4
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/simulation.md
  - docs/visual-language.md
  - app/game/simulation/simulation-core.ts
  - app/game/rendering/render-frame.ts
  - tests/game-enemies.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the current playable room easier to read after the generated sprite pass by increasing on-screen player/enemy sprite scale and slowing basic zombies so early waves feel less rushed. This task deliberately does not add player-built walls; wall building needs a separate product decision for controls, placement, cost, durability, and zombie interaction.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player and enemy render scales make characters easier to see at the current enlarged arena camera scale without changing gameplay collision bodies.
- [x] #2 Basic zombie movement speed is slower in simulation state and documented as the canonical first-playable value.
- [x] #3 Focused rendering and enemy/simulation tests cover the new readable scale and slower zombie pacing.
- [x] #4 Canonical gameplay, simulation, and visual docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Increase current player and enemy render scales in app/game/rendering/render-frame.ts without changing physics radii or simulation positions.
2. Reduce the canonical base zombie movementSpeed in app/game/simulation/simulation-core.ts and update docs/gameplay.md and docs/simulation.md to match.
3. Add focused tests in tests/game-rendering.test.ts and tests/game-enemies.test.ts for readable scales and slower zombie speed.
4. Run targeted tests, lint, typecheck, full tests, and whitespace checks; record any browser limitation.
5. Finalize TASK-28.7 and commit only the task file plus directly related code/docs/test hunks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented readability tuning after the generated sprite pass: player render scale increased to 1.22, zombie render scale to 1.14, and brute render scale to 1.34 without changing simulation collision bodies. Reduced canonical enemy movement speeds to zombie 1.45 units/second and brute 1.15 units/second. Updated gameplay, simulation, and visual-language docs plus focused enemy/rendering tests. Validation passed: bun test tests/game-enemies.test.ts tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Increased player and enemy render scales so the generated sprites read more clearly at the current enlarged arena zoom without changing gameplay collision bodies. Reduced canonical enemy movement speeds so base zombies and brutes create slower, more readable pressure.

Updated gameplay, simulation, and visual-language docs to record the new speeds and render-scale intent. Added focused coverage for slower enemy speed and readable render scales.

Validation passed: bun test tests/game-enemies.test.ts tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
