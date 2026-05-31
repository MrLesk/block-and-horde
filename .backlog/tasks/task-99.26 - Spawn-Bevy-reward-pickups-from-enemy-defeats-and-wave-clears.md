---
id: TASK-99.26
title: Spawn Bevy reward pickups from enemy defeats and wave clears
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 18:58'
updated_date: '2026-05-31 19:06'
labels:
  - bevy
  - lightyear
  - gameplay
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-wasm.test.ts
  - tests/game-bevy-adapter.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/gameplay.md
modified_files:
  - >-
    .backlog/tasks/task-99.26 -
    Spawn-Bevy-reward-pickups-from-enemy-defeats-and-wave-clears.md
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - docs/bevy-lightyear-runtime.md
  - game-bevy/src/lib.rs
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
parent_task_id: TASK-99
priority: high
ordinal: 93000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-created rooms now run Bevy Lightyear by default and Bevy owns pickups, enemy defeat state, and wave clearing, but reward pickups only come from configured pickups or destroyed crates. Add Bevy-owned reward pickup drops so longer online runs produce health, ammo, shotgun, and grenade rewards from enemy defeats and intermissions through the host-authored Bevy path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every fifth Bevy enemy defeat spawns one available ammo or health pickup at the defeated enemy position with a stable id and deterministic payload.
- [x] #2 Bevy wave clearing spawns one available intermission pickup near the spawn marker when a spawn marker is present, with stable id and deterministic cycling through shotgun, ammo, grenades, and health rewards.
- [x] #3 Enemy defeat and wave clear reward pickups appear in Bevy snapshots, inspect output through the TypeScript adapter, and can be collected through the existing pickup collection system.
- [x] #4 Reward pickup spawning does not duplicate pickups if the same wave clear or enemy defeat is observed across later ticks.
- [x] #5 Docs and Rust/WASM/adapter tests cover enemy and wave reward drops while keeping remaining Bevy runtime gaps explicit.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Bevy reward-drop helpers in `game-bevy/src/lib.rs` for every-fifth enemy defeat and wave-clear intermission pickups, reusing the existing `Pickup` component and snapshot path.
2. Wire enemy reward drops into `damage_zombie` after the defeat count increments, using the defeated enemy position and a stable deterministic pickup id/payload.
3. Wire wave-clear intermission drops into `clear_wave_if_complete`, using the spawn marker arena object position when present and a stable deterministic pickup id/payload cycle.
4. Add Rust tests for enemy-drop cadence/no-duplicates and wave-clear pickup placement/cycling, plus WASM/adapter tests proving snapshots/inspect/collection behavior.
5. Update `docs/bevy-lightyear-runtime.md`, rebuild generated Bevy WASM, run targeted validation, then full lint/typecheck/test/format validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned reward drops directly in the host ECS path. Enemy defeats now spawn a deterministic pickup every fifth defeat using the defeated enemy id and position. Wave clearing now looks up the spawn marker arena object and spawns one deterministic intermission pickup for the clearing wave. Rust tests cover cadence, payloads, placement, and duplicate prevention; WASM/adapter tests cover snapshot exposure, adapter inspection, and collection through the existing pickup system. Validation passed: cargo fmt --check, cargo test --manifest-path game-bevy/Cargo.toml --lib, bun run build:game-bevy, bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts, bun run check:game-bevy, bun run typecheck, bun run test:game-bevy, bun run lint, bun run test, bun run format:check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added Bevy-owned reward pickup spawning for every fifth enemy defeat and wave-clear intermissions, using stable ids and deterministic reward payload cycles.
- Extended Rust coverage for reward cadence, payloads, spawn-marker placement, and no duplicate drops; extended WASM and TypeScript adapter tests for snapshot/inspect exposure and collection.
- Updated the Bevy Lightyear runtime doc and rebuilt the generated WASM bundle.

Validation:
- cargo fmt --manifest-path game-bevy/Cargo.toml --check
- cargo test --manifest-path game-bevy/Cargo.toml --lib
- bun run build:game-bevy
- bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts
- bun run check:game-bevy
- bun run typecheck
- bun run test:game-bevy
- bun run lint
- bun run test
- bun run format:check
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
