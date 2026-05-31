---
id: TASK-97
title: Return restart to lobby
status: Done
assignee: []
created_date: '2026-05-31 13:53'
updated_date: '2026-05-31 16:02'
labels:
  - multiplayer
  - lobby
  - bug
dependencies: []
modified_files:
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-runtime.test.ts
priority: high
ordinal: 65000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Restart from the running match should leave the current match view and return players to the lobby instead of trying to restart in place. This should work for host and guests without leaving stale running state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host restart action returns the host to the lobby with the room still open when possible.
- [x] #2 Guests return to the lobby when the host restarts the match flow.
- [x] #3 Restart does not leave stale running simulation state mounted in either browser.
- [x] #4 Tests cover restart-to-lobby behavior.
- [x] #5 Implementation avoids overlapping with TASK-96 guest input mapping changes.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Host restart now opens the current room back to the lobby instead of leaving the match mounted. The host runtime calls `HostRoomClient.restartMatch()`, the host resets simulation state to lobby while preserving the active roster, and guest peer sessions clear stale running snapshot/input state when lobby state returns. Added a room orchestration regression that confirms host and guest return to lobby and stale guest render state is cleared. No canonical docs changed because this follows the existing lobby/match lifecycle model.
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
