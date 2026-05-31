---
id: TASK-99.35
title: Add Bevy revive and failure-state parity
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 20:14'
updated_date: '2026-05-31 20:24'
labels:
  - runtime
  - multiplayer
  - bevy
  - lightyear
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
  - docs/stack.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - tests/game-bevy-wasm.test.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - docs/bevy-lightyear-runtime.md
  - .backlog/tasks/task-99.35 - Add-Bevy-revive-and-failure-state-parity.md
parent_task_id: TASK-99
priority: high
ordinal: 102000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser room gameplay already runs through the Bevy Lightyear path, but the Bevy runtime still lacks the authoritative cooperative revive and no-revive failure rules described in the canonical gameplay and simulation docs. Add those rules to the Bevy gameplay snapshot path so the migrated runtime can carry downed-player recovery and match-ending survival flow without falling back to the legacy game core.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy gameplay snapshots expose downed-player revive state with reviver id, progress ticks, required ticks, revive radius, combat block radius, and blocking enemy id using the existing renderer-facing simulation contract.
- [x] #2 A downed Bevy player revives after an alive teammate stays within the revive radius for the required ticks, restoring health, clearing movement/firing/knockback intent, and emitting a `player-revived` gameplay event with the reviver id.
- [x] #3 Bevy revive progress resets when no alive teammate is in range, when the reviver changes or is downed, and while an active enemy is inside the combat block radius; spawning or defeated enemies do not block revives.
- [x] #4 When every active Bevy player is down and no revive can complete, the wave state is marked failed, match result fields are populated, and TypeScript snapshots/HUD see the match lifecycle as ended without TypeScript inventing the failure state.
- [x] #5 Bevy Lightyear host and guest snapshot mapping preserves revive state, player-revived events, and ended match result data over the existing binary state path.
- [x] #6 Canonical runtime docs remove the current statement that Bevy revives and match failure are incomplete and describe the implemented behavior.
- [x] #7 Local validation covers Rust Bevy tests, TypeScript mapping/session tests where relevant, lint/typecheck, and formatting.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Bevy constants and ECS/snapshot state for cooperative revives, matching the canonical game-core revive timing, radius, combat-block, and restored-health values.
2. Insert Bevy systems after enemy contact attacks to advance revive progress and fail the match when all players are down with no possible revive; preserve existing host-authoritative ordering and keep snapshots deterministic.
3. Extend Bevy gameplay snapshots/events with revive state, `player-downed`/`player-revived`, match lifecycle, ended tick, and run result so Lightyear binary snapshots carry the full state.
4. Update TypeScript Bevy snapshot mapping to expose `SimulationPlayerState.revive`, `SimulationMatchState.result`, ended lifecycle, and reviver event data to host and guest render paths.
5. Add focused Rust and TypeScript tests for revive progress/combat blocking/completion, failure result mapping, and Lightyear snapshot preservation.
6. Update `docs/bevy-lightyear-runtime.md` and any canonical runtime wording that still marks Bevy revives or match failure incomplete.
7. Rebuild generated Bevy WASM artifacts and run targeted validation first, then required lint/typecheck/tests/format before finalizing TASK-99.35.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned cooperative revive and no-revive failure parity. `game-bevy` now carries `PlayerRevive` state, exposes revive snapshots, emits `player-downed` and `player-revived`, restores downed players after the canonical 180-tick teammate hold, resets progress for combat block/no reviver/reviver changes, and ends the match with failed wave state plus run result when all players are down. The Bevy WASM snapshot shape now includes match state/result and event reviver ids, and the TypeScript Bevy adapter maps those fields into the renderer-facing simulation contract. Lightyear raw snapshot tests cover revive state, player-revived events, and failed match results over binary snapshot delivery.

Validation passed: `cargo test --manifest-path game-bevy/Cargo.toml`; `bun run build:game-bevy`; `bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts`; `bun run typecheck`; `bun run lint`; `bun run check:game-bevy`; `bun run test`; `bun run format:check`; `bun run validate:multi-client -- --timeout 70000`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bevy gameplay now owns cooperative revives and no-revive match failure. Revive state, revived/downed events, failed wave state, and run result snapshots are serialized through WASM and Lightyear binary snapshots, then mapped into the existing simulation contract for host and guest rendering. Runtime docs now describe this as current behavior and only leave player damage from grenade explosions as the remaining explicit gap.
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
