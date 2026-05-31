---
id: TASK-99.36
title: Apply Bevy explosions to players
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 20:27'
updated_date: '2026-05-31 20:34'
labels:
  - runtime
  - multiplayer
  - bevy
  - lightyear
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
documentation:
  - docs/gameplay.md
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - tests/game-bevy-wasm.test.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - docs/bevy-lightyear-runtime.md
  - .backlog/tasks/task-99.36 - Apply-Bevy-explosions-to-players.md
parent_task_id: TASK-99
priority: high
ordinal: 103000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Bevy Lightyear gameplay path currently applies grenade and barrel explosions to enemies and breakables but still leaves player damage as an explicit runtime gap. Add Bevy-owned explosion damage and knockback for alive players so host-authored snapshots/events carry the same environmental blast rules documented for Block & Horde.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy grenade fuse explosions and destroyed-barrel explosions damage alive players inside the blast radius, apply knockback away from the blast, and include those player ids in explosion affected entity ids.
- [x] #2 Explosion damage that reduces a player to zero marks the player down, clears movement and firing intent, clears revive progress, and emits a `player-downed` gameplay event without waiting for enemy contact damage.
- [x] #3 Downed players and players outside the blast radius are not damaged by explosions, and existing enemy, breakable, pickup, debris, and destroyed-barrel explosion behavior remains intact.
- [x] #4 Host and guest TypeScript Bevy/Lightyear snapshot paths preserve the resulting player health/status/knockback, explosion affected ids, and player-downed events over the existing binary state path.
- [x] #5 Canonical runtime docs remove the statement that grenade explosion effects on players are incomplete and describe explosion-player damage as current Bevy Lightyear behavior.
- [x] #6 Local validation covers focused Rust Bevy tests, relevant TypeScript WASM/adapter/Lightyear tests, generated Bevy WASM artifacts, lint, typecheck, unit tests, and formatting.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Confirm the current Bevy explosion contract, player health/downing components, and renderer-facing event/snapshot mapping.
2. Extend Bevy explosion application so grenade and destroyed-barrel blasts damage alive players, apply knockback, clear downed player intent/revive state, and emit player-downed events when health reaches zero.
3. Preserve existing zombie, breakable, debris, pickup, and destroyed-barrel explosion behavior while including affected player ids in explosion events.
4. Add focused Rust tests plus WASM adapter and Lightyear transport coverage for player damage/downing and snapshot/event preservation.
5. Update the Bevy runtime documentation to describe player explosion effects as implemented and rebuild generated Bevy WASM artifacts.
6. Run focused validation first, then required lint/typecheck/tests/format before finalizing TASK-99.36.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned environmental explosion damage for alive players. Grenade fuse explosions and destroyed-barrel explosions now include alive players inside the blast radius, apply knockback away from the blast, down players at zero health, clear movement/firing/revive state on downing, emit `player-downed`, and include player ids in explosion affected entity ids. Existing enemy, crate/debris, pickup, and destroyed-barrel explosion behavior is preserved.

Coverage added across Rust, direct WASM, adapter mapping, and Lightyear binary snapshot tests. `docs/bevy-lightyear-runtime.md` now describes player explosion damage as current Bevy Lightyear behavior and removes the remaining incomplete-player-explosion statement.

Validation passed: `cargo test --manifest-path game-bevy/Cargo.toml`; `bun run build:game-bevy`; `bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts`; `bun run typecheck`; `bun run lint`; `bun run format:check`; `bun run check:game-bevy`; `bun run test`; `bun run validate:multi-client -- --timeout 70000`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bevy Lightyear explosions now damage and down players as authoritative gameplay state. Grenade and destroyed-barrel blast effects update player health/status/knockback, emit player-downed plus explosion events, and preserve those snapshots/events through the WASM adapter and Lightyear binary path. Runtime docs now describe explosion-player damage as implemented current behavior.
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
