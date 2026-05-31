---
id: TASK-99.39
title: Remove legacy room simulation fallback
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 20:41'
updated_date: '2026-05-31 20:43'
labels:
  - runtime
  - multiplayer
  - bevy
dependencies: []
references:
  - app/game/multiplayer/room.ts
  - tests/game-multiplayer-room.test.ts
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - app/game/multiplayer/room.ts
  - tests/game-multiplayer-room.test.ts
  - .backlog/tasks/task-99.39 - Remove-legacy-room-simulation-fallback.md
parent_task_id: TASK-99
priority: high
ordinal: 106000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Room match creation still imports `createWasmGameSimulation` as a fallback when a room environment does not supply a simulation factory. Production browser environments already provide Bevy Lightyear factories. Remove that legacy fallback so room sessions cannot silently run match play on game-core.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `app/game/multiplayer/room.ts` no longer imports or calls `createWasmGameSimulation` for room match creation.
- [x] #2 `MultiplayerRoomEnvironment` requires a Bevy simulation factory, and browser room environments continue to provide `createBevyLightyearGameSimulation` plus Bevy Lightyear gameplay creation.
- [x] #3 Room tests provide explicit Bevy factories through their fake environments instead of relying on an implicit legacy fallback.
- [x] #4 Existing browser host, guest, restart, and leave-room tests continue to pass on the Bevy Lightyear room path.
- [x] #5 Local validation covers focused multiplayer room tests, lint, typecheck, full tests, formatting, and multi-client smoke.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove the `createWasmGameSimulation` import and make room simulation creation call the environment-provided factory directly.
2. Make the room environment contract require Bevy simulation and Bevy Lightyear gameplay factories where room match play needs them.
3. Update fake room environments in multiplayer tests to provide Bevy defaults explicitly, while preserving test overrides that inject specific factories.
4. Run focused room tests first, then lint, typecheck, full tests, format check, and multi-client validation before finalizing TASK-99.39.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed the room match fallback to `createWasmGameSimulation`. `MultiplayerRoomEnvironment.createSimulation` is now required, `HostRoomClient` calls that factory directly, and the browser room environment continues to provide `createBevyLightyearGameSimulation`. Bevy Lightyear gameplay creation remains optional for lower-level JSON-session tests, while browser environments and Lightyear-specific tests provide it explicitly.

Updated multiplayer room tests so fake environments default to `createBevyGameSimulation` instead of relying on a legacy game-core fallback, with Lightyear-specific tests still opting into `createBevyLightyearGameSimulation` plus `createWasmBevyGameplay({ lightyear: true })`. No doc content changed because the current docs already describe Bevy room/runtime behavior.

Validation passed: `bunx vitest run tests/game-multiplayer-room.test.ts`; `bun run typecheck`; `bun run lint`; `bun run format:check`; `bun run check:game-bevy`; `bun run test`; `bun run validate:multi-client -- --timeout 70000`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Room match creation no longer has an implicit legacy game-core fallback. Room environments must provide the simulation factory, browser rooms provide Bevy Lightyear, and fake room tests now default to the Bevy adapter or explicitly opt into Bevy Lightyear.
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
