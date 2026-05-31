---
id: TASK-99.31
title: Report Bevy fixed-tick cost in room health diagnostics
status: Done
assignee:
  - Codex
created_date: '2026-05-31 19:41'
updated_date: '2026-05-31 19:43'
labels: []
dependencies: []
documentation:
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
parent_task_id: TASK-99
priority: high
ordinal: 98000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Dense Bevy Lightyear rooms need to show whether host simulation work is contributing to movement or projectile stutter. The Bevy adapter currently reports render cadence, peer count, binary traffic, and entity pressure, but fixed-tick cost remains zero. Add Bevy-side tick-cost measurement to the existing SimulationSnapshot health metrics without changing gameplay state, Lightyear payloads, or presentation smoothing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy simulation snapshots report non-placeholder average and worst recent fixed-tick duration after running Bevy ticks.
- [x] #2 Tick-cost measurement remains diagnostics only and does not alter authoritative gameplay state, queued inputs, snapshot entity data, Lightyear packets, or presentation smoothing.
- [x] #3 Tick-cost samples reset with a new match simulation reset so old dense-room pressure does not leak into the next lobby/run.
- [x] #4 Focused tests cover deterministic Bevy tick-cost reporting, reset behavior, and preservation of existing render/peer/outbound/entity health metrics.
- [x] #5 Canonical docs describe Bevy room health diagnostics as including fixed-tick cost alongside render cadence, peer count, binary traffic, and entity pressure.
- [x] #6 Required validation passes locally before completion.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the Bevy TypeScript simulation adapter with a bounded recent fixed-tick duration sample list, matching the existing health-metric pattern already used for render-frame samples.
2. Measure elapsed wall-clock time around Bevy fixed-tick advancement and renderer-facing snapshot/event mapping, record average per advanced tick, and expose average/worst recent tick duration through the existing SimulationSnapshot health metrics.
3. Clear tick-cost samples in reset alongside render, peer, and outbound diagnostics so a restarted lobby/run starts clean.
4. Add focused Vitest coverage with deterministic performance.now stubbing for tick-cost reporting, reset clearing, and preservation of render/peer/outbound/entity metrics.
5. Update canonical docs so Bevy Lightyear room health diagnostics include fixed-tick cost.
6. Run focused tests first, then lint, typecheck, Bevy check, full tests, and format check before finalizing and committing TASK-99.31.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation passed: focused Bevy/Lightyear suite plus full `bun run lint`, `bun run typecheck`, `bun run check:game-bevy`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy fixed-tick cost diagnostics in the TypeScript Bevy simulation adapter. The adapter now records bounded per-tick duration samples around Bevy tick advancement and renderer-facing mapping, exposes average and worst recent tick cost through existing SimulationSnapshot health metrics, and clears those samples on reset with the other room health diagnostics.

Focused coverage stubs `performance.now()` for deterministic tick-cost metrics, verifies diagnostics do not mutate authoritative entity state, preserves existing render/peer/outbound/entity health fields, and proves reset clears old pressure metrics. Canonical docs now state that Bevy Lightyear room health includes fixed-tick cost alongside render cadence, peer count, binary traffic, and entity pressure.

Validation: `bunx vitest run tests/game-bevy-adapter.test.ts`; `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts tests/game-multiplayer-room.test.ts`; `bun run lint`; `bun run typecheck`; `bun run check:game-bevy`; `bun run test`; `bun run format:check`.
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
