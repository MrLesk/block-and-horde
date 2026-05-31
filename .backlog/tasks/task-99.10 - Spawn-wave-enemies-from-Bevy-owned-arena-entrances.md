---
id: TASK-99.10
title: Spawn wave enemies from Bevy-owned arena entrances
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 16:15'
updated_date: '2026-05-31 16:24'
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
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 77000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Teach the Bevy gameplay slice to start horde pressure from arena entrance objects so Bevy-backed room matches are not empty after the match starts. This is a focused migration slice under TASK-99: Bevy should own wave spawn state and expose it through the WASM snapshot for the TypeScript simulation adapter, while breakable destruction, pickups, scoring, full wave clears, and the production Lightyear session switch remain outside this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy gameplay starts wave 1 during running fixed-tick updates when entrance arena objects exist and no wave has started.
- [x] #2 Bevy gameplay spawns wave enemies from entrance arena objects with stable ids, wave metadata, spawn-warning status, activation tick, and active status after the warning duration.
- [x] #3 Bevy gameplay snapshots expose wave state and richer enemy state needed by the TypeScript simulation contract without relying on adapter-only enemy metadata for wave-spawned enemies.
- [x] #4 The TypeScript Bevy wrapper and simulation adapter map Bevy wave state and wave-spawned enemies into renderer-facing snapshots, including active enemy counts and entrance positions.
- [x] #5 Focused Rust and Vitest coverage proves Bevy-backed simulations spawn horde enemies from canonical arena entrances during room/match play.
- [x] #6 Canonical Bevy/Lightyear runtime docs describe Bevy-owned entrance wave spawning and the remaining partial-migration limits.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Bevy wave state resources and richer zombie snapshot fields in `game-bevy/src/lib.rs`, using the existing game-core wave constants and entrance rotation pattern as the local analogue.
2. Add Bevy systems that start wave 1 on the first running tick when entrances exist, spawn warning-state enemies from entrance arena objects, activate them after the warning duration, and keep existing movement limited to active zombies.
3. Rebuild the Bevy WASM bridge and update `wasm-bevy-gameplay.ts` types for wave state and richer zombie snapshots.
4. Update `bevy-game-simulation.ts` so match wave state, active enemy counts, entrance positions, and generated enemy fields come from the Bevy snapshot.
5. Extend Rust, adapter, and room orchestration tests to prove entrance spawning in Bevy-backed match play; update `docs/bevy-lightyear-runtime.md`; run focused and full validation before committing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Bevy now owns the first wave spawn state for Bevy-backed simulations: entrance arena objects start wave 1, warning-state zombies spawn with stable ids and activation ticks, inactive spawning zombies do not move, and active zombies resume normal pursuit after the warning duration. The WASM snapshot now exposes wave state and richer zombie state; the TypeScript Bevy adapter maps that state into the existing simulation contract and active enemy metrics. Full wave clears, scoring, breakable damage, pickups, later-wave enemy mixes, and the production Lightyear session switch remain outside this task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy-owned entrance wave spawning for the migration slice. Added wave state and richer zombie snapshots to the Bevy gameplay crate, rebuilt the WASM bridge, mapped the new state through the TypeScript simulation adapter, extended Rust/Vitest room coverage, and documented the current Bevy/Lightyear runtime boundary. Validation passed: `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
