---
id: TASK-107.2.1
title: Build the deterministic first playable simulation slice
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 00:21'
labels: []
dependencies: []
modified_files:
  - docs/gameplay.md
  - docs/protocol.md
  - docs/simulation.md
  - game-bevy/Cargo.lock
  - game-bevy/Cargo.toml
  - game-bevy/src/lib.rs
  - game-bevy/src/presentation/mod.rs
  - game-bevy/src/simulation/mod.rs
  - game-bevy/src/simulation/authority.rs
  - game-bevy/src/simulation/components.rs
  - game-bevy/src/simulation/contracts.rs
  - game-bevy/src/simulation/definitions.rs
  - game-bevy/src/simulation/deterministic.rs
  - game-bevy/src/simulation/event_serde.rs
  - game-bevy/src/simulation/state.rs
  - game-bevy/src/simulation/systems.rs
  - game-bevy/src/simulation/tests.rs
  - game-bevy/src/simulation/tests/authority.rs
  - game-bevy/src/simulation/tests/combat.rs
  - game-bevy/src/simulation/tests/contracts.rs
  - game-bevy/src/simulation/tests/support.rs
  - game-bevy/src/simulation/wire_u64.rs
  - game-bevy/src/web/mod.rs
parent_task_id: TASK-107.2
ordinal: 136000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Define exact serde-backed public gameplay contracts and implement a seeded 60 Hz match with stable IDs, one or more registered players, the canonical arena, movement and collision, Sidearm combat, Zombies, wave one, failure, restart, and 20 Hz snapshots. Keep all balance in definitions and all presentation state outside simulation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Public inputs, snapshots, events, entity records, enums, IDs, and camelCase serialization match canonical docs and reject unknown data
- [x] #2 Exact-tick tests prove deterministic movement, collision, Sidearm damage, Zombie behavior, wave one, failure, restart, stable IDs, and snapshot cadence
- [x] #3 The host authority API works natively and through a minimal wasm-bindgen boundary without TypeScript gameplay state
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Define strict serde contracts and centralized first-slice definitions before simulation logic.
2. Build a Bevy ECS authority with deterministic tick, stable IDs, seeded counters, player registration/input, arena collision, and snapshot publication every three ticks.
3. Add Sidearm projectiles, Zombie spawn/pursuit/contact/damage, wave-one lifecycle, all-players-down failure, and restart.
4. Expose a minimal native and wasm-bindgen authority API without generated compatibility glue.
5. Add exact-tick and serialization tests, run full validation, complete independent spec and quality reviews, then commit and push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented strict serde gameplay contracts, centralized first-slice tuning, deterministic integer-coordinate Bevy ECS authority, source-bound monotonic input validation, Sidearm combat, Zombie wave-one behavior, failure/results/restart, exact 20 Hz publication, and a direct wasm-bindgen boundary. Canonical docs already define this behavior, so no documentation text change was required. Validation passed: cargo test (19 tests), cargo check --all-targets, cargo fmt --check, wasm32 release build, and full bun run validate including lint, Nuxt typecheck, app tests, Cloudflare build/config/dry-run, Worker smoke, and diff check. Implementation remains In Progress only for the requested independent spec and quality review gate before push.

Independent spec review P1 fixed: every public unsigned 64-bit contract value now uses strict canonical decimal strings in human-readable formats and native u64 values in binary serializers. JSON numbers, signs, leading zeros, and out-of-range values are rejected. Added exact token and above-2^53 round-trip coverage, bincode native-representation coverage, and WASM-facing JSON assertions. Updated protocol and simulation docs. Validation passed with 22 Rust tests, all-targets check, rustfmt, wasm32 release build, and full bun run validate.

Final spec-test gap closed: authoritative simulation and WASM-facing tests now independently assert that root seed 501 derives run seed 11677519910397623013 and that raw JSON contains the exact quoted runSeed token. Removed circular payload-derived comparisons. Validation passed with 22 Rust tests, rustfmt, and the wasm32 release build.

Independent quality review findings fixed: GameplayEventKind now preserves strict adjacent-tag JSON while using native enum encoding for binary serializers; complete realistic bincode round trips cover PlayerInput, GameplaySnapshot, GameplayEvent, and StepOutput. Player removal clears enemy targets and ends running or paused matches immediately with noPlayersRemaining when the roster becomes empty. Deterministic input normalization uses squared limits and ceiling integer magnitude, weapon definitions derive published speed from the per-tick simulation tuning, rejected-input assertions now verify ticks, acknowledgements, and movement, wave tests pin literal entrance positions, and the simulation test monolith is split into focused authority, combat, contracts, and shared-support modules. Validation passed: 26 Rust tests, cargo check --all-targets, cargo fmt --check, wasm32 release build, and full bun run validate including lint, Nuxt typecheck, 4 app tests, Cloudflare build/config/dry-run, Worker smoke, and diff check.

Independent specification review and code-quality review both approved the final implementation with no open findings.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built and hardened the deterministic first playable Rust/Bevy simulation slice with strict lossless JSON and binary contracts, stable seeded authority state, source-bound inputs, Sidearm and Zombie gameplay, exact wave-one behavior, deterministic player-removal finality, results/restart flow, three-tick snapshot cadence, direct WASM calls, and focused exact-tick replay coverage. Human-readable 64-bit values remain canonical decimal strings while binary serialization uses native u64 values. All targeted and full repository validation passes; push remains pending the requested review gate.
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
