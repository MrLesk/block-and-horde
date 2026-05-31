---
id: TASK-99.15
title: Accumulate Bevy adapter frame time for fixed-step host motion
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 17:25'
updated_date: '2026-05-31 17:28'
labels:
  - runtime
  - bevy
  - performance
dependencies: []
references:
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/simulation-core/wasm-game-simulation.ts
  - game-core/src/simulation.rs
  - tests/game-bevy-adapter.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 82000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the Bevy-backed simulation adapter advance fixed ticks from accumulated render-frame elapsed time instead of dropping fractional frame time. This keeps host-owned Bevy player, enemy, and projectile motion moving at the intended 60 Hz even on high-refresh or jittery displays where individual animation frames can be shorter than one fixed tick. Match the current game-core timing contract: accumulated time is simulation clock state, not gameplay authority, and paused or ended simulations must not accrue ticks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Bevy simulation adapter accumulates positive elapsed frame time and advances a fixed tick only when accumulated time reaches the configured fixed delta.
- [x] #2 Sub-tick elapsed calls preserve leftover accumulator time so repeated high-refresh frames still advance Bevy players, enemies, and projectiles at the expected rate.
- [x] #3 Manual fixed-tick stepping remains deterministic and does not depend on render-frame elapsed time.
- [x] #4 Paused, ended, and lobby Bevy simulations do not accrue elapsed-time ticks from render-frame stepping.
- [x] #5 Bevy simulation inspection reports the current accumulator milliseconds consistently with the existing simulation clock contract.
- [x] #6 Focused tests cover sub-frame accumulation, accumulator carryover, manual tick stepping, and non-running lifecycle behavior.
- [x] #7 Canonical Bevy runtime docs mention that the adapter now follows the same accumulated fixed-step timing model used by the current game core.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bevy adapter elapsed stepping now accumulates render-frame time into fixed 60 Hz ticks, preserves sub-tick carryover for high-refresh frames, keeps manual stepTicks deterministic, and exposes accumulatorMs through inspection. Focused adapter tests cover sub-frame accumulation, carryover, manual stepping independence, and lobby/paused/ended non-accrual. Bevy runtime docs now state that the adapter follows the current game-core accumulated fixed-step timing model.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
