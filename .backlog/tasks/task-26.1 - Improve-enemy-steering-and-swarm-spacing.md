---
id: TASK-26.1
title: Improve enemy steering and swarm spacing
status: Done
assignee:
  - Codex
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 19:49'
labels:
  - gameplay
  - simulation
  - enemies
milestone: m-0
dependencies:
  - TASK-25
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/simulation.md
  - docs/visual-language.md
  - app/game/simulation/simulation-core.ts
  - tests/game-waves.test.ts
  - tests/game-simulation.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make zombies and brutes move like a readable horde instead of stacking directly on the same pursuit line. Enemy behavior must remain host-simulation-owned and deterministic. The implementation should use simulation state to combine target pursuit with local enemy separation/spacing and obstacle-aware sliding where practical, without moving AI into rendering or Workers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Active enemies pursue alive targets while maintaining readable spacing from nearby active enemies, reducing overlap and single-file stacking in common wave scenarios.
- [x] #2 Enemy movement remains deterministic from simulation state and respects existing target reachability, physics collision, active enemy caps, and performance budgets.
- [x] #3 Obstacle interaction improves enough that enemies slide or redistribute around solid arena objects instead of repeatedly compressing into blocked lines when alternate movement is available.
- [x] #4 Focused tests cover separation/spacing behavior, target pursuit preservation, and budget-safe horde movement.
- [x] #5 Canonical docs describe the current enemy movement model and any tuned spacing constants; lint, typecheck, unit tests, browser smoke, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, TASK-26/TASK-26.1, docs/gameplay.md, docs/simulation.md, app/game/simulation/types.ts, app/game/simulation/simulation-core.ts, and focused enemy/wave tests.
2. Keep ownership limited to enemy steering/swarm spacing: simulation enemy behavior, focused simulation tests, and canonical gameplay/simulation docs. Avoid rendering/HUD/runtime changes so TASK-26.2 can run in parallel.
3. Implement deterministic enemy steering that combines target pursuit with bounded local separation from nearby active enemies and simple obstacle sliding/redistribution using existing arena-object reachability/collision helpers.
4. Preserve existing authority and budgets: no Workers/DO gameplay, no render-driven state, no unbounded entity growth, no backwards compatibility shims.
5. Add focused tests for target pursuit, enemy separation/spacing, obstacle pressure behavior, and performance/budget preservation.
6. Run targeted tests, then lint/typecheck/unit validation as feasible; update docs and TASK-26.1 final notes before marking Done.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started implementation as Worker A. Reviewed AGENTS.md, Backlog execution/finalization workflow, TASK-26/TASK-26.1, docs/stack.md, docs/gameplay.md, docs/simulation.md, app/game/simulation/types.ts, app/game/simulation/simulation-core.ts, physics collision setup, and focused enemy/wave/simulation tests. Baseline targeted command `bun test tests/game-enemies.test.ts tests/game-waves.test.ts tests/game-simulation.test.ts` passed: 13 tests, 0 failures. Current approach stays within the recorded plan: preserve direct-route target reachability, add deterministic bounded separation among active enemies, add local solid-object steering around chosen movement, and update focused docs/tests.

Implementation complete. Added simulation-owned deterministic horde steering with direct pursuit as the primary vector, bounded local separation among active enemies, and local solid-object slide steering before Rapier collision resolution. Added focused tests for separation while preserving pursuit, existing reachable-target retargeting, obstacle slide steering, and full active enemy-cap movement without dynamic body growth. Validation: `bun test tests/game-enemies.test.ts tests/game-waves.test.ts tests/game-simulation.test.ts` passed after edits (16 tests, 0 failures); `bun run lint` passed; `bun run typecheck` passed; `bun test` passed (90 tests, 0 failures); `git diff --check` passed; `bun run validate:multi-client` passed through room creation, peer connection, readiness, match start, and game route mount.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented simulation-side horde steering for zombies and brutes. Enemy movement now keeps direct reachable-target pursuit as the primary vector, adds deterministic bounded separation from nearby active enemies, and adds local tangent slide/clearance steering when projected movement would clip intact solid arena objects before Rapier resolves authoritative collisions.

Updated focused enemy tests for spacing, target pursuit preservation, obstacle slide behavior, and full active enemy-cap movement without growing dynamic body budgets. Updated canonical gameplay and simulation docs with the current movement model and tuned constants.

Validation passed: `bun test tests/game-enemies.test.ts tests/game-waves.test.ts tests/game-simulation.test.ts` (16 tests), `bun run lint`, `bun run typecheck`, `bun test` (90 tests), `git diff --check`, and `bun run validate:multi-client`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
