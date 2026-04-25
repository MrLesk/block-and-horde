---
id: TASK-26.3
title: Telegraph enemy spawns and wave pressure
status: Done
assignee:
  - Codex
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 20:10'
labels:
  - gameplay
  - simulation
  - rendering
  - waves
milestone: m-0
dependencies:
  - TASK-25
  - TASK-26.1
  - TASK-26.2
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/game/simulation/simulation-core.ts
  - app/game/rendering/render-frame.ts
  - tests/game-waves.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make wave spawns readable and fair by telegraphing enemy entrances before enemies become active threats. The host simulation must own spawn timing and enemy state, while rendering/HUD reads current spawn/wave state to show warning pulses and emergence feedback.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Wave entrances telegraph upcoming spawns before active enemies can damage players, with timing defined in simulation or documented host events.
- [x] #2 Spawning enemies have clear presentation and cannot create unreadable instant-contact moments at entrances.
- [x] #3 Wave pressure remains deterministic and respects existing budgets, spawn cadence, active enemy caps, and multiplayer protocol boundaries.
- [x] #4 Focused tests cover spawn telegraph timing, enemy status transitions, and render mapping for spawn warnings/emergence.
- [x] #5 Canonical gameplay/visual/protocol docs describe spawn warnings; lint, typecheck, unit tests, browser smoke, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, TASK-26/TASK-26.3, docs/gameplay.md, docs/visual-language.md, docs/protocol.md, app/game/simulation/simulation-core.ts, app/game/rendering/render-frame.ts, and focused wave/rendering tests.
2. Build on completed TASK-26.1 enemy steering and TASK-26.2 combat feedback. Keep host simulation authoritative for spawn timing/status and keep renderer presentation derived from snapshots/events.
3. Define canonical spawn telegraph timing and enemy status transition semantics without adding runtime fallbacks or separate LAN/online behavior.
4. Add warning/emergence render feedback for entrance spawns using the existing effect/render-frame contract where practical.
5. Add focused tests for telegraph timing, enemy non-contact/spawning behavior, status transition, and render mapping.
6. Update canonical gameplay/visual/protocol docs, run targeted tests plus lint/typecheck/unit validation as feasible, then update TASK-26.3 AC/DoD/final summary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented host-owned spawn telegraphs as snapshot state: wave-created enemies enter with `spawning` status plus `spawnStartedTick` and `spawnActivationTick`, reserve wave pressure/cap budget, and become `active` after a 30-tick warning. Spawning enemies do not register physics bodies, move, target, deal contact damage, or receive damage before activation; activation registers the physics body and starts a 12-tick contact grace via attack cooldown.

Renderer maps spawning/enemy emergence directly from snapshot status/timing fields using existing render-frame entities and asset aliases: hostile spawn-warning marker, translucent spawning silhouette, and short emergence pulse after activation. No new gameplay authority, runtime fallback, or separate LAN/online path was added.

Validation passed: `bun test tests/game-waves.test.ts tests/game-rendering.test.ts`; expanded targeted `bun test tests/game-waves.test.ts tests/game-rendering.test.ts tests/game-local-playable.test.ts tests/game-enemies.test.ts tests/game-performance.test.ts tests/game-weapons.test.ts tests/game-simulation.test.ts`; `bun run typecheck`; `bun run lint`; `bun run test`; `git diff --check`; `bun run validate:multi-client`; `bun run validate:cloudflare`; `bun run smoke:worker`. Nuxt/Tailwind sourcemap and chunk-size build warnings are pre-existing build warnings and did not fail validation.

Follow-up fixed the spawn contact grace off-by-one caused by active enemy cooldowns decrementing later in the activation tick. Activation now stores one extra internal cooldown tick so the snapshot still shows a 12-tick grace after same-tick cooldown processing, and the first possible contact damage occurs exactly at `spawnActivationTick + 12`. Added exact boundary assertions in `tests/game-waves.test.ts`. Validation passed: `bun test tests/game-waves.test.ts`; `bun test tests/game-waves.test.ts tests/game-rendering.test.ts tests/game-local-playable.test.ts`; `bun run typecheck`; `bun run lint`; `bun run test`; `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented spawn telegraphs for wave enemies. Wave-created enemies now enter snapshots as `spawning` with host-owned spawn start/activation ticks, reserve wave pressure and active-cap budget, stay out of Rapier until activation, and become active after a 30-tick warning with a 12-tick contact grace. Rendering derives warning and emergence presentation from those snapshot fields: a hostile entrance pulse, translucent spawning enemy, and short emergence pulse.

Updated focused wave/render tests plus the local playable flow to respect activation timing. Canonical gameplay, simulation, visual-language, and protocol docs now describe spawn warnings and snapshot-owned timing. Validation passed: focused wave/render tests, expanded simulation/render/local targeted tests, full unit suite, lint, typecheck, whitespace check, multi-client browser smoke, Cloudflare dry-run validation, and local Worker smoke.

Follow-up: fixed the contact grace off-by-one in `activateSpawningEnemies()` by accounting for same-tick active cooldown decrement. Wave tests now assert no damage through `spawnActivationTick + 11` and first damage exactly at `spawnActivationTick + 12`. Docs did not need changes because the canonical rule remains a full 12-tick contact grace.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
