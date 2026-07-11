---
id: TASK-107.2.1
title: Build the deterministic first playable simulation slice
status: In Progress
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 00:00'
labels: []
dependencies: []
modified_files:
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
  - game-bevy/src/simulation/state.rs
  - game-bevy/src/simulation/systems.rs
  - game-bevy/src/simulation/tests.rs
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
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built the deterministic first playable Rust/Bevy simulation slice with strict lossless public contracts, stable seeded authority state, authorized inputs, Sidearm and Zombie gameplay, wave-one failure/restart flow, 3-tick snapshot cadence, direct WASM calls, and exact-tick replay coverage. Human-readable 64-bit values are canonical decimal strings while binary serialization remains native u64. Full repository validation passes; independent review and push remain pending.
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
