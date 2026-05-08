---
id: TASK-75
title: Make online lobby Start Game enter the arena
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-08 18:16'
updated_date: '2026-05-08 18:23'
labels:
  - multiplayer
  - runtime
  - frontend
  - bug
dependencies: []
references:
  - app/pages/lobby/host.vue
  - 'app/pages/invite/[roomCode].vue'
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - app/components/game/runtime/GameRuntimeShell.vue
documentation:
  - docs/gameplay.md
  - docs/protocol.md
modified_files:
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - 'app/pages/invite/[roomCode].vue'
  - app/pages/lobby/host.vue
  - docs/gameplay.md
  - docs/protocol.md
  - tests/game-multiplayer-room.test.ts
  - tests/public-lobby.test.ts
priority: high
ordinal: 41000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the online lobby start flow so pressing Start Game does not leave hosts and guests stuck in the lobby. Starting a room should mount a running arena view, advance the host-owned simulation, publish host snapshots to online guests, and allow zero-local-player hosts to watch the match without a separate spectator mode.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host Start Game transitions from the online lobby to an arena surface instead of leaving the user on a started lobby screen.
- [x] #2 The host browser advances the authoritative simulation after start and publishes one simulation step per frame to all connected guest sessions.
- [x] #3 Host-local players keep their claimed lobby input devices and can control their fighters after start; hosts with zero local players can still watch the running match.
- [x] #4 Invite guests transition from lobby to an arena surface when the host starts and send their input through the existing guest peer session while rendering host snapshots.
- [x] #5 Focused tests cover the start transition contract and host simulation stepping without per-guest double-stepping; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context brief: The current room start path only updates lobby snapshots. `HostRoomClient.startMatch()` starts the simulation/session but `app/pages/lobby/host.vue` keeps rendering `LobbyShell` and then stops its lobby input runtime. No component mounts the arena, no frame loop calls the host simulation after start, and guest pages keep rendering the lobby even after `GuestRoomClient` reaches `started`. Existing reusable pieces are `GameRuntimeShell.vue` for local arena lifecycle, `GameSceneRenderer` for rendering `SimulationSnapshot`, `GameHudOverlay`/`buildGameHudState` for HUD, and `HostPeerSession` for guest input and snapshot publication. Main risk: stepping once per guest would advance the authoritative simulation multiple times per frame, so stepping must be centralized in the room client.

Plan:
1. Add explicit started-match APIs to `HostRoomClient`: expose the current simulation snapshot, queue host-local simulation input commands, and step the simulation once per frame while publishing the same step result to all guest sessions.
2. Add the small public method needed on `HostPeerSession` to publish a precomputed step result without advancing simulation again.
3. Add online arena runtime components for host and guest pages using the existing renderer/HUD/runtime pieces. Host component keeps claimed local input devices from the lobby, queues input for active local players, advances the host room client, and renders the authoritative snapshot. Guest component renders snapshots from `GuestRoomClient` and sends runtime input through `GuestPeerSession`.
4. Update `GuestRoomClient` with a narrow method for reading render state and sending input after start; convert protocol host snapshots into renderable `SimulationSnapshot` objects for the guest arena.
5. Switch host/invite page templates from `LobbyShell` to the online arena component once `room.status === 'started'`, without adding a separate spectator mode or local/online split.
6. Add focused tests for page/component wiring and room/session stepping once per frame for multiple guests. Update gameplay/protocol docs for the start transition.
7. Run focused tests, lint, typecheck, full tests, whitespace check, and local SSR smoke before finalizing, committing, and pushing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented a real started-room arena path instead of leaving online rooms on `LobbyShell`. Host rooms now expose match snapshot, input queueing, and centralized `stepMatch`; `HostPeerSession` can publish a precomputed step result so the room advances the authoritative simulation once per frame and sends the same result to all guests. Host and invite pages now swap to online runtime shells when `room.status === 'started'`.

Validation passed: focused multiplayer/public/runtime tests; `bun run typecheck`; `bun run lint`; full `bun run test` with 18 files / 155 tests; `git diff --check`; local SSR smoke of `/lobby/host`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the online Start Game flow so started rooms leave the lobby and mount an arena. Added host and guest online runtime shells that reuse the existing renderer/HUD/runtime pieces. The host shell keeps claimed local input devices, queues host-local input into the authoritative simulation, advances the room once per frame, and renders the authoritative snapshot. The guest shell renders host snapshots from the existing guest peer session and sends runtime input through the existing guest input channel.

Extended `HostRoomClient` with narrow started-match APIs for current match snapshots, input queueing, centralized stepping, and basic pause/resume/end control. Added `HostPeerSession.publishStepResult()` so multiple guests receive the same simulation step without causing per-guest double stepping. Host and invite pages now switch from `LobbyShell` to the online arena components once room status is `started`.

Updated gameplay/protocol docs and focused tests for the started-room transition and single-step multi-guest simulation behavior. Validation passed: focused multiplayer/public/runtime tests, lint, typecheck, full unit suite, whitespace check, and local `/lobby/host` SSR smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
