---
id: TASK-99.3
title: Adapt Bevy gameplay snapshots to the runtime simulation contract
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:20'
updated_date: '2026-05-31 15:24'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - app/game/simulation-core/types.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/index.ts
  - docs/bevy-lightyear-runtime.md
  - tests/game-bevy-adapter.test.ts
parent_task_id: TASK-99
priority: high
ordinal: 70000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Let the browser runtime consume the Bevy WASM gameplay bridge through the existing simulation-shaped data path. This moves the migration beyond a raw bridge by translating Bevy players, zombies, projectiles, ticks, and input sequence state into the snapshot shape the renderer and runtime shell already understand, without switching production match play yet.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A TypeScript adapter loads the Bevy WASM bridge and exposes a simulation-like API for registering players and zombies, queuing player input, stepping fixed ticks, reading snapshots, and disposing resources.
- [x] #2 The adapter maps Bevy player, zombie, and projectile data into the existing simulation snapshot contract closely enough for the current renderer-facing tests to consume it.
- [x] #3 Focused tests prove the adapter produces smooth tick-to-tick positions for players, zombies, and projectiles from the Bevy runtime data.
- [x] #4 The adapter is exported from a stable module path that can be used by a future runtime shell switch without replacing the current production runtime in this task.
- [x] #5 Documentation records that the Bevy runtime can now feed the app simulation contract while production match play remains on the existing runtime until the switch is explicit.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add `app/game/bevy-core/bevy-game-simulation.ts` with a Bevy-backed adapter that loads `createWasmBevyGameplay` and exposes the subset of the `GameSimulation`-style API needed for the Bevy slice: register players/enemies, queue player input, step fixed ticks, snapshot, inspect, drain events, and dispose.
2. Keep unsupported production-only operations explicit by throwing clear errors rather than silently pretending full gameplay support exists.
3. Map Bevy player, zombie, and projectile snapshots into the existing `SimulationSnapshot` shape with stable defaults for lifecycle, health metrics, weapon definitions, match state, and renderer-facing fields.
4. Export the adapter from `app/game/bevy-core/index.ts` without changing the current production runtime import path.
5. Add focused Vitest coverage proving the adapter produces renderer-compatible snapshots and smooth tick-to-tick deltas for players, zombies, and projectiles.
6. Update `docs/bevy-lightyear-runtime.md` to record that Bevy can now feed the app simulation contract while production match play remains on the existing runtime until an explicit switch.
7. Run targeted tests, lint/typecheck, full tests, and format checks before finalizing and committing only this task's files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented a Bevy-backed TypeScript simulation adapter that loads the WASM bridge, registers players and zombies, queues input, advances fixed ticks, emits snapshots, and exposes inspection/event/dispose methods without switching production match play.

Unsupported full-game operations such as pickups, arena objects, manual projectile registration, entity removal, and reset now fail explicitly in the adapter so the partial migration cannot silently masquerade as complete gameplay support.

Validation passed: bunx vitest run tests/game-bevy-adapter.test.ts, bun run typecheck, bun run lint, bun run test, bun run format:check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a Bevy-backed TypeScript adapter that presents the WASM gameplay bridge through the existing GameSimulation-shaped API. The adapter maps Bevy players, zombies, projectiles, lifecycle, input sequence state, health metrics, weapon definitions, and match data into SimulationSnapshot so renderer-facing code can consume Bevy runtime data without replacing production match play yet.

Exported createBevyGameSimulation from app/game/bevy-core and added focused Vitest coverage for tick-to-tick player, zombie, and projectile movement plus renderer frame compatibility. Updated docs/bevy-lightyear-runtime.md to record that Bevy can now feed the app simulation contract and that unsupported full-game operations are explicit adapter errors.

Validation passed: bunx vitest run tests/game-bevy-adapter.test.ts, bun run typecheck, bun run lint, bun run test, bun run format:check.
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
