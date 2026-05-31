---
id: TASK-99.24
title: Advance Bevy waves through clearing and later enemy mixes
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 18:40'
updated_date: '2026-05-31 18:47'
labels:
  - bevy
  - lightyear
  - gameplay
dependencies: []
references:
  - game-bevy/src/lib.rs
  - game-core/src/waves.rs
  - game-core/src/enemies.rs
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/gameplay.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 91000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-created rooms now run Bevy Lightyear by default and can spawn wave 1, defeat enemies, and collect pickups. Add Bevy-owned wave progression so online matches do not stall after the first wave: completed waves clear into intermission, later waves start automatically with canonical tuning, later enemy kinds use their canonical stats, and wave events flow through the existing renderer-facing event path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy clears a wave after its full budget has spawned and every enemy from that wave is defeated, awards the canonical clear score bonus, and moves wave state into intermission.
- [x] #2 Bevy intermission countdown starts the next wave automatically with canonical budget, active cap, spawn cadence, and minimum limits.
- [x] #3 Bevy wave enemy selection supports canonical later-wave brute and runner mixes, and those enemy kinds expose canonical health, speed, contact damage/radius/cooldown/knockback, and score values in snapshots.
- [x] #4 Bevy emits wave-started, wave-cleared, and enemy-defeated events from fixed ticks, and the TypeScript Bevy adapter maps them into SimulationEvent without throwing.
- [x] #5 Docs and tests cover wave progression support and keep remaining Bevy runtime gaps explicit.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `game-bevy/src/lib.rs` wave systems so intermission ticks down, completed waves clear, clear bonuses apply, and later waves start with canonical tuning.
2. Add canonical brute/runner constants and enemy-stat helpers so later-wave enemy snapshots match the product rules.
3. Emit Bevy gameplay events for wave-started, wave-cleared, and enemy-defeated at the same fixed-tick points that mutate state.
4. Extend the TypeScript Bevy adapter event mapping to accept those gameplay events as `SimulationEvent` values.
5. Add focused Rust/WASM/adapter tests for clearing, intermission restart, later enemy mixes, and event mapping; update `docs/bevy-lightyear-runtime.md` remaining-gap language.
6. Run targeted Bevy validation, then full repository validation before finalizing and committing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned wave clearing, intermission countdown, automatic next-wave starts, canonical wave tuning, later-wave brute/runner selection and stats, plus wave-started/wave-cleared/enemy-defeated event emission. The TypeScript Bevy adapter now type-guards and maps those gameplay events through the renderer-facing SimulationEvent path.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy wave progression for the online Bevy Lightyear gameplay path. Waves now clear after the spawned budget is fully defeated, award the canonical clear score bonus, enter intermission, and automatically start later waves with canonical budget, active cap, spawn cadence, and minimum limits. Later-wave brute and runner spawns now use canonical health, speed, contact, cooldown, knockback, and score defaults. Bevy now emits wave-started, wave-cleared, and enemy-defeated gameplay events, and the TypeScript Bevy adapter maps those events into SimulationEvent values without rejecting them. Updated Rust, WASM, and adapter tests plus the Bevy Lightyear runtime doc. Validation passed: cargo fmt --manifest-path game-bevy/Cargo.toml, cargo test --manifest-path game-bevy/Cargo.toml --lib, bun run build:game-bevy, bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts, bun run check:game-bevy, bun run typecheck, bun run test:game-bevy, bun run lint, bun run test, bun run format:check.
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
