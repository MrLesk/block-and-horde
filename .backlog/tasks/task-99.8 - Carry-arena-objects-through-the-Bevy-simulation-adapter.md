---
id: TASK-99.8
title: Carry arena objects through the Bevy simulation adapter
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 16:02'
updated_date: '2026-05-31 16:04'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-multiplayer-room.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 75000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the Bevy-backed simulation adapter preserve arena object registrations from the room/local playable config so Bevy-backed room snapshots can render the canonical arena while the deeper Bevy physics and Lightyear session migration continues. This is a migration slice under TASK-99; it should match the existing simulation contract for registration, snapshot, inspection, reset, and removal without adding runtime compatibility fallbacks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy-backed simulations register arena objects from initial config and expose them in snapshots with the same contract fields and defaults as the current Rust/WASM simulation core.
- [x] #2 Direct arena object registration through the adapter returns the registered state and updates snapshot and inspection state.
- [x] #3 Removing an arena object through the adapter removes it from snapshot and inspection state, and reset clears/repopulates arena objects from the provided config.
- [x] #4 Unsupported partial-migration operations for manual projectile and pickup registration/removal remain explicit errors.
- [x] #5 Room orchestration tests using the Bevy simulation factory prove match snapshots include canonical local arena objects across match start and restart.
- [x] #6 Canonical Bevy/Lightyear runtime docs describe the expanded adapter coverage and remaining production-runtime limits.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Mirror the current Rust/WASM arena object registration defaults in the Bevy TypeScript adapter: preserve id/kind/position/size/solid/bodyMode/damage/health fields, use fixed zero velocities, and keep insertion order stable.
2. Include arena objects in Bevy adapter snapshots, health metrics, and inspection state; support direct registration, removal, and reset repopulation.
3. Keep manual projectile and pickup registration/removal as explicit unsupported partial-migration errors.
4. Extend focused Bevy adapter tests and the Bevy-injected room orchestration test to cover canonical arena objects across match start and restart.
5. Update `docs/bevy-lightyear-runtime.md`, run focused validation, then full lint/typecheck/test/format checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented arena object passthrough in the Bevy TypeScript adapter by mirroring the current Rust/WASM registration defaults: fixed zero velocities, default fixed body mode, default damage 15, default health/maxHealth 100, insertion-order snapshots, inspection registry entries, removal, and reset repopulation. This slice preserves renderer/lifecycle contract data only; Bevy-owned arena physics, breakable damage, pickups, waves, and full match rules remain outside this subtask.

Validation passed: `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-multiplayer-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added arena object contract coverage to the Bevy simulation adapter so Bevy-backed room snapshots can carry the canonical local arena while the broader runtime migration continues. The adapter now registers arena objects from config and direct calls, includes them in snapshots and inspection, supports arena-object removal and reset repopulation, and preserves explicit unsupported errors for manual projectile and pickup operations. Focused tests cover adapter registration/removal/inspection/reset and room orchestration proves the Bevy-injected match includes canonical arena objects across match start and restart. Updated the Bevy/Lightyear runtime docs to describe the expanded adapter coverage and remaining production-runtime limits.

Validation: `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-multiplayer-room.test.ts`; `bun run lint`; `bun run typecheck`; `bun run test`; `bun run format:check`.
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
