---
id: TASK-99.9
title: Move arena objects into the Bevy gameplay slice
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 16:08'
updated_date: '2026-05-31 16:13'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-multiplayer-room.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/generated/block_and_horde_bevy.d.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm.d.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 76000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make arena objects owned by the Bevy gameplay slice instead of only by the TypeScript adapter. This removes a production-switch blocker: Bevy-backed match snapshots should come from Bevy-owned arena entities, and solid arena walls should affect player, zombie, and projectile movement in the headless gameplay loop. This remains a focused migration slice under TASK-99; breakable damage, pickups, waves, and the full Lightyear session switch stay outside this task unless already required by tests in this slice.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Bevy gameplay crate can register, snapshot, remove, and reset arena objects with the same public contract fields needed by the TypeScript simulation adapter.
- [x] #2 The browser WASM bridge exposes arena object registration/removal and the TypeScript Bevy wrapper uses those methods instead of storing adapter-only arena object state.
- [x] #3 Bevy-backed simulation snapshots and inspection state derive arena objects from Bevy WASM snapshots, including default body mode, damage, health, max health, and zero velocity fields.
- [x] #4 Solid Bevy arena objects block player movement, zombie movement, and projectile travel in focused gameplay tests without introducing fake TypeScript-side collision behavior.
- [x] #5 Existing Bevy adapter and room orchestration tests continue to prove canonical local arena objects survive match start and restart.
- [x] #6 Canonical Bevy/Lightyear runtime docs describe that arena objects are now Bevy-owned in the slice and note the remaining limits for breakables, pickups, waves, and the production session switch.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Bevy ECS arena object components, registration/removal/reset helpers, and snapshot serialization in `game-bevy/src/lib.rs`.
2. Add simple fixed-tick solid rectangle collision in the Bevy gameplay systems for players, zombies, and projectiles, with Rust tests proving blocked motion and projectile removal.
3. Rebuild the Bevy WASM bridge and update `wasm-bevy-gameplay.ts` to expose arena object registration/removal and arena object snapshots.
4. Refactor `bevy-game-simulation.ts` so arena objects come from Bevy WASM snapshots rather than adapter-owned state, preserving existing simulation contract defaults.
5. Update focused adapter/room tests as needed, update `docs/bevy-lightyear-runtime.md`, then run focused validation and full lint/typecheck/test/format checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned arena objects in `game-bevy`: arena object registration, snapshots, removal, reset cleanup, and generated browser methods now live in the Bevy WASM slice. The TypeScript adapter no longer stores adapter-only arena object state; it registers arena objects through the Bevy wrapper and maps `snapshot.arena_objects` back into the renderer-facing simulation contract.

Added focused solid-rectangle collision in the Bevy tick for players, zombies, and projectiles. This is intentionally a basic authoritative gameplay slice, not the final full Rapier-equivalent model: breakable damage, pickups, waves, and the production Lightyear session switch remain outside this subtask.

Validation passed: `bun run build:game-bevy`, `bun run check:game-bevy`, `bun run test:game-bevy`, `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-multiplayer-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved arena object ownership into the Bevy gameplay slice. `game-bevy` now has arena object ECS registration, snapshots, removal, reset cleanup, and basic solid-object collision for players, zombies, and projectiles. The generated WASM bridge exposes arena object register/remove methods, and the TypeScript Bevy wrapper plus simulation adapter now consume arena objects from Bevy snapshots instead of keeping adapter-only state. Focused tests cover Bevy-owned arena object defaults, removal/reset, actor/projectile collision, and the existing Bevy-backed room orchestration path.

Updated `docs/bevy-lightyear-runtime.md` to describe Bevy-owned arena objects and the remaining partial-migration limits. Breakable damage, pickups, waves, full match rules, and the production Lightyear session switch remain open under the parent migration task.

Validation: `bun run build:game-bevy`; `bun run check:game-bevy`; `bun run test:game-bevy`; `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-multiplayer-room.test.ts`; `bun run lint`; `bun run typecheck`; `bun run test`; `bun run format:check`.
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
