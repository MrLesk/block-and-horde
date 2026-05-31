---
id: TASK-100.3
title: Codify the room client and fighter model
status: Done
assignee:
  - Codex
created_date: '2026-05-31 21:31'
updated_date: '2026-06-01 00:27'
labels:
  - architecture
  - lobby
  - multiplayer
dependencies:
  - TASK-100.2
documentation:
  - docs/protocol.md
  - docs/gameplay.md
modified_files:
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/components/lobby/LobbyShell.vue
  - app/components/lobby/lobby-fixtures.ts
  - app/game/hud/hud-state.ts
  - app/game/multiplayer/protocol.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - docs/bevy-lightyear-runtime.md
  - docs/gameplay.md
  - docs/protocol.md
  - docs/simulation.md
  - tests/game-multiplayer-protocol.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-runtime.test.ts
  - tests/public-lobby.test.ts
parent_task_id: TASK-100
priority: high
ordinal: 110000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the room model explicit in code and documentation: connected browser clients expose available local inputs, accepted fighters occupy an ordered roster, and the host browser owns authority for the match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Room documentation separates connected clients, available local inputs, active fighters, and host authority as first-class terms.
- [x] #2 Runtime-facing room snapshot types and tests reflect ordered fighters instead of product-facing local-vs-online player categories.
- [x] #3 Lobby copy remains actor-facing and does not expose transport or internal room implementation details.
- [x] #4 Roster tests prove fighters keep their position until leaving and later fighters shift forward after a leave.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Room snapshots now expose ordered `fighters` with stable `rosterIndex` values, and lobby control state uses `fighters` instead of `players`. Host and guest lobby views consume the same roster model while host-computer input affordances remain available cards rather than roster occupants. Documentation defines connected clients, available local inputs, active fighters, and host authority as the room model.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The lobby/runtime room contract now uses one ordered fighter roster. Fighters receive P-numbers from `rosterIndex`, keep their position while present, and later fighters shift forward after a leave. Protocol and gameplay docs describe the current room model without local-vs-online player categories in the player-facing lobby contract. Verification passed with lint, typecheck, unit tests, format/diff check, and multi-client validation.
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
