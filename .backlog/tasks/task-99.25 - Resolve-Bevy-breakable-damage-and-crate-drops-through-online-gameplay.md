---
id: TASK-99.25
title: Resolve Bevy breakable damage and crate drops through online gameplay
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 18:48'
updated_date: '2026-05-31 18:56'
labels:
  - bevy
  - lightyear
  - gameplay
dependencies: []
references:
  - game-bevy/src/lib.rs
  - game-core/src/projectiles.rs
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 92000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-created rooms now run Bevy Lightyear by default and Bevy owns projectiles, arena objects, pickups, waves, and core combat events, but Bevy projectiles still treat crates and barrels only as blocking solids. Add Bevy-owned breakable damage so online matches can destroy crates and barrels through the host-authored Bevy path, spawn crate rewards, and publish breakable/explosion events through the existing renderer-facing contract.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy weapon projectiles damage intact crate, barrel, and gameplay-debris arena objects through traveled-segment hit detection while fixed walls remain blocking-only.
- [x] #2 Destroyed Bevy crates transition to destroyed/non-solid state, spawn one deterministic pickup at the crate position, and spawn up to three deterministic gameplay debris arena objects within the debris and dynamic-body budgets.
- [x] #3 Destroyed Bevy barrels transition to destroyed/non-solid state and emit an authoritative explosion event that damages active enemies and nearby breakables without spawning persistent debris.
- [x] #4 Bevy grenade fuse explosions damage nearby active enemies and breakable arena objects, include affected entity ids and spawned debris ids in explosion events, and emit breakable-destroyed events for destroyed breakables.
- [x] #5 The TypeScript Bevy adapter maps breakable-destroyed events and spawnedEntityIds without throwing, and docs/tests cover breakable support while keeping remaining gaps explicit.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `game-bevy/src/lib.rs` projectile hit detection so breakable arena objects are separate hits from blocking walls and zombies.
2. Add Bevy breakable damage helpers that transition destroyed objects to destroyed/non-solid, preserve snapshots, emit `breakable-destroyed`, and generate deterministic crate pickups/debris within budgets.
3. Extend grenade fuse explosions and barrel explosions to affect active zombies and nearby breakables, with explosion events carrying affected ids and spawned debris ids.
4. Extend the TypeScript Bevy adapter event mapping to accept `breakable-destroyed` and forward `spawnedEntityIds` from Bevy events.
5. Add Rust, WASM, and adapter coverage for projectile crate destruction, grenade crate/debris behavior, barrel explosion behavior, and event mapping.
6. Update `docs/bevy-lightyear-runtime.md`, rebuild generated Bevy WASM, run targeted validation, then full lint/typecheck/test/format validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned breakable damage for projectile traveled-segment hits and grenade fuse explosions. Crates now destroy into one deterministic pickup plus capped gameplay debris, barrels emit explosion events without persistent debris, and Bevy events now carry spawned entity ids for renderer-facing mapping.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy-owned breakable damage and crate drops for the online Bevy Lightyear gameplay path. Weapon projectiles now distinguish blocking walls from damageable crates, barrels, and gameplay debris. Destroyed crates remain in snapshots as destroyed/non-solid, spawn one deterministic pickup, and spawn capped gameplay debris. Destroyed barrels remain destroyed/non-solid and emit explosion events without persistent debris. Grenade fuse explosions now damage nearby active enemies and breakable arena objects, emit breakable-destroyed events, and include affected ids plus spawned debris ids in explosion events. Updated the TypeScript Bevy event mapping for breakable-destroyed and spawnedEntityIds, rebuilt generated WASM, added Rust/WASM/adapter tests, and updated the Bevy Lightyear runtime doc. Validation passed: cargo fmt --manifest-path game-bevy/Cargo.toml, cargo test --manifest-path game-bevy/Cargo.toml --lib, bun run build:game-bevy, bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts, bun run check:game-bevy, bun run typecheck, bun run test:game-bevy, bun run lint, bun run test, bun run format:check.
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
