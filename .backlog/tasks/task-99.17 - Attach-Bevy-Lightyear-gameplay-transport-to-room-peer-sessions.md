---
id: TASK-99.17
title: Attach Bevy Lightyear gameplay transport to room peer sessions
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 17:43'
updated_date: '2026-05-31 17:49'
labels:
  - runtime
  - bevy
  - multiplayer
dependencies: []
references:
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/bevy-lightyear-gameplay-session.ts
  - tests/game-multiplayer-room.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/index.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 84000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Wire the browser-side Bevy Lightyear gameplay session boundary into the actual room host/guest peer lifecycle as an explicit opt-in transport path. The current production JSON room session remains the renderer feed until the later session switch, but rooms using a lightyear-enabled Bevy simulation should create matching host and guest raw-link sessions over the existing state DataChannel, send guest input through Lightyear into the host Bevy world, and flush host-authored Bevy snapshots back to the guest.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A lightyear-enabled Bevy simulation factory exposes the underlying Bevy gameplay instance used by the room host simulation so peer sessions can share the authoritative host world.
- [x] #2 Host room peer setup creates a Bevy Lightyear host peer session over the existing state DataChannel when the host simulation is lightyear-enabled.
- [x] #3 Guest room peer setup creates a Bevy Lightyear guest session over the existing state DataChannel when the guest environment opts into Bevy Lightyear gameplay transport.
- [x] #4 Guest input sent through `GuestRoomClient.sendInput` uses Bevy Lightyear input transport when available, reaches the host Bevy simulation, and advances the existing online player without replacing the player id or roster position.
- [x] #5 Host match stepping flushes host-authored Bevy Lightyear snapshots over the state DataChannel without causing the JSON peer session to reject binary packets.
- [x] #6 Focused room orchestration tests cover lobby join, input selection, match start, Bevy Lightyear guest input, host Bevy movement, and guest receipt of host-authored Bevy Lightyear snapshots.
- [x] #7 Canonical docs state that room peer sessions can now attach the Bevy Lightyear gameplay transport while JSON snapshots remain the current renderer feed until the explicit replication/render switch.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the Bevy adapter with a lightyear-enabled simulation factory that returns the same `GameSimulation` contract while exposing the shared `WasmBevyGameplay` instance for room peer transports.
2. Add optional Bevy Lightyear session hooks to multiplayer peer sessions: guest input uses typed Lightyear `PlayerInput` when present, host stepping flushes typed Bevy snapshots, and JSON sessions ignore binary state-channel packets instead of treating them as invalid messages.
3. Add room environment hooks so host and guest clients can opt into Bevy Lightyear gameplay transport without making it the production default yet.
4. Extend room orchestration tests with a Bevy Lightyear opt-in room: lobby join, input selection, match start, guest input, host movement, and guest receipt of raw Bevy snapshots through the state DataChannel.
5. Update `docs/bevy-lightyear-runtime.md` and `docs/protocol.md` to record the current room lifecycle boundary and that JSON snapshots still feed rendering until the explicit replication/render switch.
6. Run focused room and Bevy transport tests, then full validation: lint, typecheck, test, and format check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Room peer sessions now use Bevy Lightyear only when explicitly supplied with a lightyear-enabled Bevy simulation and guest gameplay factory. JSON snapshots continue to feed the renderer, but state-channel binary packets are accepted and routed by the Bevy Lightyear bridge so the migration can proceed without breaking the current UI path.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added an opt-in Bevy Lightyear transport path to the real multiplayer room lifecycle. A lightyear-enabled Bevy simulation now exposes its shared `WasmBevyGameplay`, host peer setup attaches a Bevy Lightyear host session to the existing state DataChannel, and guest peer setup can create a matching Bevy Lightyear guest session when the room environment opts in. Guest input uses typed Lightyear `PlayerInput` when that session is present, host stepping flushes host-authored Bevy snapshots, and the JSON peer session now accepts binary state-channel packets when Bevy Lightyear is attached. Focused room orchestration coverage proves lobby join, input selection, match start, typed Bevy Lightyear input, host Bevy movement, and guest receipt of host-authored Bevy snapshots. Docs now state that room peer sessions can attach the Bevy Lightyear gameplay transport while JSON snapshots remain the current renderer feed until the explicit replication/render switch. Validation passed: focused Bevy Lightyear room test, lint, typecheck, full test suite, and format check.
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
