---
id: TASK-20
title: Implement enemies and wave pressure
status: Done
assignee:
  - Codex
created_date: '2026-04-24 20:21'
updated_date: '2026-04-24 22:13'
labels:
  - game
  - enemies
  - waves
milestone: m-0
dependencies:
  - TASK-1
  - TASK-6
  - TASK-7
  - TASK-8
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8600
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the first playable enemy and wave behavior on top of the simulation, rendering, and physics foundation. This task owns enemy spawning, pursuit, attack pressure, wave pacing, and enemy interactions with gameplay physics.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Enemies spawn and pursue players according to the gameplay docs.
- [x] #2 Enemies can damage players and respond to weapon hits, explosions, knockback, obstacles, and breakables according to the gameplay docs.
- [x] #3 Wave progression has documented pacing, escalation, spawn limits, and failure or continuation behavior.
- [x] #4 Enemy and wave state is represented in simulation state and can be rendered without Pixi display objects driving gameplay decisions.
- [x] #5 Tests cover spawn rules, pursuit or targeting rules, damage interactions, wave progression, and entity budget behavior where defined.
- [x] #6 Lint, typecheck, and tests pass locally or any limitation is recorded in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend serializable simulation types with enemy attack/AI fields and wave state/configuration: phase, budget, spawned/defeated counts, active cap, cadence, intermission, next spawn tick, and entrance positions.
2. Implement enemy definitions and AI inside app/game/simulation/simulation-core.ts: zombie/brute stats, nearest-alive-player targeting, pursuit velocity, contact damage/cooldown, player knockback, and match end when all active players are down.
3. Implement host-owned wave ticking inside simulation-core: initialize wave 1 on match start, spawn enemies from configured entrances, enforce active caps, escalate budgets/cadence/brute mix, emit wave-started/wave-cleared, award wave clear score, and continue through intermissions without a victory condition.
4. Keep rendering/runtime out of scope: snapshots expose serializable enemy and wave state only; no Pixi/UI decisions drive gameplay.
5. Update docs/gameplay.md and docs/simulation.md with canonical enemy and wave pacing/ownership rules.
6. Add focused Vitest coverage for spawn rules, targeting/pursuit, contact damage/knockback, weapon/explosion/breakable interactions, wave progression, active enemy budget, continuation, and all-players-down failure behavior; adjust existing simulation/render/physics/weapon tests only where the serializable state shape requires it.
7. Run pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare; finalize TASK-20 through Backlog MCP with checked AC/DoD, final summary, and Done status. No commit.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery complete before implementation. Read AGENTS.md, AGENT-SPAWN-NOTES.md, docs/stack.md, docs/gameplay.md, docs/simulation.md, docs/visual-language.md, Backlog workflow overview, task-execution guide, task-finalization guide, and TASK-20. Reviewed simulation-core/types, physics collision/world code, existing weapon/physics/rendering tests, package validation scripts, and the runtime config only to understand current data consumers. TASK-21 Backlog file is modified by parallel work and will be left untouched.

Implementation complete. Added serializable wave state/configuration and enemy combat fields, host-owned wave spawning/progression, zombie/brute pursuit and contact attacks, wave clear scoring/intermissions, failure on all active players down, and canonical docs/tests. Validation passed: targeted simulation suite, pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare. Parallel TASK-21/runtime/HUD files were present in the worktree and left untouched.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented TASK-20 enemy and wave pressure in the authoritative host simulation.

Summary:
- Added serializable enemy combat fields and match wave state, including wave phase, budget, spawned/defeated counts, active cap, cadence, intermission, and entrance positions.
- Implemented zombie/brute definitions, nearest reachable alive-player targeting, pursuit through simulation velocity, contact damage/cooldown, player knockback, score awards, wave spawning, active enemy budgets, escalation, intermissions, continuation, and failed-wave match end when all active players are down.
- Documented canonical enemy stats, wave pacing, spawn limits, intermission/continuation/failure behavior, and simulation ownership in docs/gameplay.md and docs/simulation.md.
- Added focused tests for enemy targeting/pursuit, contact damage, weapon/explosion/breakable interactions, wave spawning, active cap behavior, continuation, brute escalation, and failure behavior.

Validation:
- pnpm exec eslint app/game/simulation/simulation-core.ts app/game/simulation/types.ts tests/game-enemies.test.ts tests/game-waves.test.ts
- pnpm test tests/game-enemies.test.ts tests/game-waves.test.ts tests/game-weapons.test.ts tests/game-physics.test.ts tests/game-simulation.test.ts
- pnpm lint
- pnpm typecheck
- pnpm test
- pnpm validate:cloudflare

No commit was created.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
