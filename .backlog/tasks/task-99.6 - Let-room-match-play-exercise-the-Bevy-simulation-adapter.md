---
id: TASK-99.6
title: Let room match play exercise the Bevy simulation adapter
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:50'
updated_date: '2026-05-31 15:52'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - app/game/multiplayer/room.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/simulation-core/wasm-game-simulation.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-bevy-adapter.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
modified_files:
  - app/game/multiplayer/room.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 73000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the Bevy migration from isolated adapter tests into the online room lifecycle. The host room should be able to create its match simulation through an injected factory so tests can run the existing lobby, start, input, snapshot, restart, and leave flow against the Bevy-backed simulation without changing the default production runtime yet. This keeps production room behavior stable while proving the integration boundary needed for the eventual switch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host room clients can receive a simulation factory through their environment and use it for initial room creation, late simulation creation, and restart-to-lobby reset paths.
- [x] #2 The default host room path still uses the existing WASM game-core simulation when no factory is provided.
- [x] #3 Room orchestration tests can run the host/guest start flow against the Bevy simulation adapter and observe Bevy-driven player movement, input sequence acknowledgement, and projectile travel in host snapshots sent to guests.
- [x] #4 Restart-to-lobby and guest removal paths continue to work with both the default game-core simulation and the Bevy simulation adapter.
- [x] #5 Documentation records that the room lifecycle can now exercise Bevy-backed simulation while production match play remains on the default runtime until the explicit switch.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added a host-room simulation factory hook to `MultiplayerRoomEnvironment` and routed both initial room simulation creation and late `ensureSimulation` creation through it. The default path still falls back to `createWasmGameSimulation`, preserving current production runtime behavior. Added room orchestration coverage that injects `createBevyGameSimulation`, runs the existing host/guest join and match flow, sends guest input, steps the host match, verifies Bevy-applied input acknowledgement and projectile movement in the guest-authoritative snapshot, restarts to the lobby, and verifies guest removal clears the Bevy simulation player. Updated `docs/bevy-lightyear-runtime.md` to record that the room lifecycle can now exercise the Bevy adapter while production match play remains on the default runtime until the explicit switch.

Validation passed: `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-multiplayer-session.test.ts tests/game-multiplayer-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Room match orchestration can now run against the Bevy-backed simulation adapter through an injected simulation factory. The default room path still creates the existing `game-core` WASM simulation, while tests now prove the same host/guest lifecycle can drive Bevy player movement, input sequence acknowledgement, projectile snapshots, restart-to-lobby, and guest removal.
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
