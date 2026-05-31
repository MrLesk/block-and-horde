---
id: TASK-99.11
title: Resolve Bevy projectile hits against enemies
status: Done
assignee:
  - Codex
created_date: '2026-05-31 16:26'
updated_date: '2026-05-31 16:35'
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
  - app/game/bevy-core/index.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the Bevy gameplay slice closer to replaceable match play by making fired projectiles authoritative combat objects instead of visual-only moving bodies. Bevy-backed simulations should expose stable projectile identity and apply pistol projectile hits to active enemies so shooting produces deterministic enemy damage, defeat, score, and wave defeat state through the WASM snapshot and TypeScript simulation adapter. Keep this focused under TASK-99: shotgun, grenades, pickups, breakable object destruction, player damage, full wave clearing, and the production Lightyear session switch remain outside this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy-fired pistol projectiles have stable ids and snapshot fields for kind, owner, velocity, damage, knockback impulse, age ticks, and lifetime ticks.
- [x] #2 Bevy projectile movement removes pistol projectiles when they reach lifetime, hit an intact solid arena object, or hit an active enemy along the traveled segment.
- [x] #3 Active enemy snapshots expose health, max health, movement speed, contact tuning, score value, target player id, and knockback velocity from Bevy-owned state rather than TypeScript-only defaults.
- [x] #4 Pistol projectile hits reduce active enemy health, apply knockback velocity, defeat enemies at zero health, update wave defeated count and match score/defeat counters, and remove defeated enemies from active pressure metrics.
- [x] #5 The TypeScript Bevy wrapper and simulation adapter map the richer Bevy projectile, enemy, and match score state into renderer-facing snapshots without index-derived projectile ids.
- [x] #6 Focused Rust and Vitest coverage proves Bevy-backed shooting damages and defeats active enemies while preserving stable projectile ids, and canonical docs describe the newly owned combat behavior and remaining migration limits.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend Bevy gameplay state in `game-bevy/src/lib.rs`: add stable projectile ids/age/lifetime/combat fields, enemy health/combat fields, match score/defeat counters, and helper defaults derived from the existing `game-core` constants for pistol/zombie behavior.
2. Update Bevy systems so pistol shots spawn stable projectile entities, projectile movement checks traveled segments against solid arena objects and active enemy contact circles, applies enemy damage/knockback/defeat, updates wave defeated count plus match score/defeat counters, and excludes defeated enemies from movement and pressure.
3. Expand Bevy snapshots and WASM TypeScript types for richer projectile, enemy, and match score state, then update `bevy-game-simulation.ts` to map those fields directly instead of deriving projectile ids from array index or using adapter-only combat defaults.
4. Add Rust and Vitest coverage for stable projectile ids, damaging hits, defeating hits, wave defeat accounting, active enemy metrics, and room snapshot mapping.
5. Rebuild the Bevy WASM bridge, update `docs/bevy-lightyear-runtime.md`, run focused checks first, then full lint/typecheck/test/format validation before finalizing the Backlog task and committing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Bevy projectiles now carry stable ids and combat fields through the WASM snapshot, and active zombie combat state is owned by Bevy rather than filled in by TypeScript defaults. This task intentionally kept scope to pistol projectile hits against active zombies. Breakable object damage, pickups, non-pistol weapons, wave clearing, player damage, and the production Lightyear session switch remain outside this task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy-owned pistol projectile hit resolution against active zombies. The Bevy gameplay slice now spawns stable projectile ids, snapshots projectile velocity/damage/age/lifetime fields, snapshots zombie health/combat/target/knockback state, applies traveled-segment projectile hits, marks defeated zombies, and updates score, enemy defeat count, active enemy metrics, and wave defeated count. The TypeScript Bevy wrapper and adapter now map those authoritative fields directly, generated WASM bindings were rebuilt, and docs describe the new combat boundary plus remaining migration limits. Validation passed: `bun run check:game-bevy`, `bun run test:game-bevy`, `bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts tests/game-multiplayer-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
