---
id: TASK-99.12
title: Resolve Bevy enemy contact attacks against players
status: Done
assignee:
  - Codex
created_date: '2026-05-31 16:37'
updated_date: '2026-05-31 16:44'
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
  - tests/game-bevy-wasm.test.ts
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
ordinal: 79000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the Bevy gameplay slice closer to replaceable match play by making enemy contact attacks affect Bevy-owned player state. Bevy-backed simulations should expose player health, status, and knockback through the WASM snapshot and TypeScript adapter, and active enemies should damage and down alive players on contact with cooldowns. Keep this focused under TASK-99: revives, match failure, player physics removal, pickup healing, full wave clearing, and the production Lightyear session switch remain outside this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy player snapshots expose status, health, max health, and knockback velocity from Bevy-owned state instead of TypeScript-only defaults.
- [x] #2 Player registration through the Bevy WASM wrapper preserves configured health and max health for Bevy-backed simulations.
- [x] #3 Active enemies select only alive players as movement targets and snapshot their current target player id from Bevy-owned targeting state.
- [x] #4 Active enemies apply contact damage to alive players inside their contact radius when their contact cooldown is ready, then reset their cooldown.
- [x] #5 Contact attacks apply player knockback, reduce Bevy-owned player health, down players at zero health, clear downed player movement/firing intent, and ignore downed players for future movement and targeting.
- [x] #6 Focused Rust and Vitest coverage proves Bevy-backed enemy contact attacks damage and down players, update adapter snapshots, and keep downed players from continuing to move; canonical docs describe the newly owned contact-damage behavior and remaining migration limits.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend Bevy player state in `game-bevy/src/lib.rs` with status, health, max health, and knockback velocity; extend player snapshots and WASM registration so configured health values reach Bevy.
2. Update Bevy systems so input and movement apply only to alive players, active enemies target only alive players, and a new contact-attack system applies enemy damage/knockback/cooldowns and downs players at zero health.
3. Update `wasm-bevy-gameplay.ts`, generated WASM bindings, and `bevy-game-simulation.ts` so player status/health/knockback and enemy target state come from Bevy snapshots rather than adapter defaults.
4. Add focused Rust and Vitest coverage for configured player health, enemy contact damage, player downing, target exclusion, and adapter snapshot mapping.
5. Rebuild Bevy WASM, update `docs/bevy-lightyear-runtime.md`, run focused validation, then full lint/typecheck/test/format before finalizing Backlog and committing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Bevy now owns player health, max health, alive/down status, and contact knockback for Bevy-backed simulations. Enemy contact attacks remain scoped to active zombies and alive players; revives, match failure, pickups, wave completion parity, non-pistol weapons, and the production Lightyear session switch remain outside this task.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy-owned player contact damage handling for the migration runtime slice. Player registration now carries configured health into Bevy, player snapshots expose Bevy-owned status/health/max health/knockback, active enemies target only alive players, and a new Bevy system applies contact damage, cooldown resets, knockback, and downing. The TypeScript Bevy adapter maps these fields through to simulation snapshots, and docs now describe Bevy-owned enemy contact attacks plus remaining migration limits.

Validation passed: `bun run check:game-bevy`, `bun run test:game-bevy`, `bun run build:game-bevy`, focused Vitest for Bevy WASM/adapter/multiplayer room tests, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check` after `cargo fmt --manifest-path game-bevy/Cargo.toml`.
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
