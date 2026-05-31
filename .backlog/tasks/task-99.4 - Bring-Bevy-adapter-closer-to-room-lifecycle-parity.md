---
id: TASK-99.4
title: Bring Bevy adapter closer to room lifecycle parity
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:27'
updated_date: '2026-05-31 15:31'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/multiplayer/room.ts
  - app/components/game/runtime/GameRuntimeShell.vue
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
  - tests/game-bevy-adapter.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 71000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the Bevy gameplay bridge and TypeScript adapter carry the player input state and lifecycle operations needed by the existing local and online room shells. This subtask does not switch production match play yet; it removes concrete blockers that would prevent Bevy snapshots from driving the current renderer and room lifecycle safely.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy gameplay snapshots include player movement intent, aim direction, firing state, and last applied input sequence so renderer-facing simulation snapshots can preserve control/facing state.
- [x] #2 The TypeScript Bevy simulation adapter maps the new Bevy player state into SimulationPlayerState instead of relying on stale previous snapshot defaults.
- [x] #3 The Bevy adapter supports reset and removing player/enemy entities so lobby roster changes and restart-to-lobby flows can be exercised against Bevy without throwing.
- [x] #4 Focused tests cover Bevy adapter input/facing/firing state, stale input ordering, reset, entity removal, and renderer-compatible snapshots.
- [x] #5 Documentation records the expanded Bevy adapter contract while production match play remains on the existing runtime until the explicit switch.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `game-bevy/src/lib.rs` snapshots so player entries carry movement intent, aim direction, firing state, and last applied input sequence, and expose reset/player removal/zombie removal methods through wasm-bindgen.
2. Regenerate `app/game/bevy-core/generated` with `bun run build:game-bevy` so the browser bridge matches the Rust API.
3. Update `app/game/bevy-core/wasm-bevy-gameplay.ts` and `app/game/bevy-core/bevy-game-simulation.ts` to map the richer player state, reset the Bevy core synchronously, and remove player/enemy entities through the bridge.
4. Expand focused Vitest and Rust tests to cover stale input preservation, facing/firing mapping, reset, removal, and renderer-compatible snapshots.
5. Update `docs/bevy-lightyear-runtime.md` and TASK-99 notes, then run focused checks plus lint/typecheck/full tests/format before committing only this task's files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Extended the Bevy gameplay snapshot payload with player movement intent, aim direction, firing state, and last applied input sequence so the TypeScript adapter can preserve renderer-facing facing/control state from Bevy instead of carrying stale defaults.

Added Bevy WASM reset, removePlayer, and removeZombie operations and wired them through the TypeScript bridge and adapter for lobby roster and restart-to-lobby lifecycle churn.

Validation passed: bun run build:game-bevy, bunx vitest run tests/game-bevy-adapter.test.ts, bun run test:game-bevy, bun run check:game-bevy, bun run typecheck, bun run lint, bun run test, bun run format:check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Extended the Bevy gameplay bridge so player snapshots now include movement intent, aim direction, firing state, and last applied input sequence. The TypeScript Bevy simulation adapter maps those fields into SimulationPlayerState, which removes the stale/default facing and firing values that would block renderer-facing Bevy integration.

Added Bevy reset, player removal, and zombie removal operations through wasm-bindgen and the TypeScript wrapper, then wired them into the adapter so lobby roster changes and restart-to-lobby reset can be exercised without throwing for player/enemy lifecycle operations. The Bevy generated browser module was rebuilt from the updated Rust API.

Focused tests now cover renderer-compatible Bevy snapshots, input/facing/firing mapping, stale input ordering, reset, and entity removal. Documentation records the expanded Bevy slice while production match play remains on the existing runtime until an explicit switch.

Validation passed: bun run build:game-bevy, bunx vitest run tests/game-bevy-adapter.test.ts, bun run test:game-bevy, bun run check:game-bevy, bun run typecheck, bun run lint, bun run test, bun run format:check.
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
