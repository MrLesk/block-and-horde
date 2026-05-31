---
id: TASK-99.23
title: Collect Bevy pickups for online weapon and health rewards
status: Done
assignee:
  - Codex
created_date: '2026-05-31 18:30'
updated_date: '2026-05-31 18:37'
labels:
  - bevy
  - lightyear
  - gameplay
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-simulation-wasm.test.ts
  - game-core/src/pickups.rs
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/gameplay.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.d.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm.d.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 90000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-created rooms now run Bevy Lightyear and Bevy can fire limited weapons, but pickups are still absent from the Bevy adapter. Add Bevy-owned pickup registration, snapshots, collection, rewards, and collection events so online rooms can grant health, ammo, shotgun shells, and grenades through the same host-authored path as the renderer-facing simulation contract.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy can register, snapshot, inspect, and remove pickup entities with canonical id, kind, position, amount, and availability fields.
- [x] #2 Alive Bevy players collect touched pickups during fixed ticks, consumed pickups disappear from snapshots, and downed players do not collect pickups.
- [x] #3 Health, ammo, shotgun, and grenades pickups update Bevy player health and limited-weapon inventory according to canonical rules.
- [x] #4 Bevy pickup-collected gameplay events are returned from TypeScript step results and can be published by host sessions through the existing event path.
- [x] #5 The Bevy adapter no longer throws for pickup registration/removal, maps pickup snapshots into SimulationSnapshot, and docs/tests reflect pickup support while keeping remaining gaps explicit.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Bevy pickup component/registration/snapshot/removal types and include pickups in GameplaySnapshot and reset/despawn paths.
2. Add a collect-pickups Bevy system after player movement that only alive players collect touched available pickups.
3. Apply canonical pickup rewards: health clamps to max health, ammo refills already-held limited weapons, shotgun grants/adds shells, grenades grants/adds uses.
4. Emit pickup-collected gameplay events in Bevy snapshots and map them to SimulationEvent values in the TypeScript Bevy adapter.
5. Update the WASM bridge types, Bevy adapter registration/removal/inspection/snapshot mapping, tests, docs, generated WASM, and validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned pickup registration, snapshots, removal, fixed-tick collection, canonical health/ammo/shotgun/grenade rewards, and pickup-collected events. The TypeScript Bevy adapter now maps pickup snapshots into SimulationSnapshot, returns pickup-collected SimulationEvent values from step results, and supports register/remove pickup through the adapter.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy-owned pickup support for the online Bevy Lightyear gameplay path. Pickups can now be registered, snapped, inspected, removed, collected by alive players, and consumed during fixed ticks. Collection applies canonical health, ammo, shotgun, and grenade rewards, emits pickup-collected events, and maps those events through the TypeScript Bevy adapter for existing host publication. Updated WASM bridge types/generated bindings, Bevy adapter snapshot/event mapping, Rust and Vitest coverage, and docs. Validation passed: bun run build:game-bevy, bun run check:game-bevy, bun run test:game-bevy, bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts, bun run lint, bun run typecheck, bun run test, bun run format:check.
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
