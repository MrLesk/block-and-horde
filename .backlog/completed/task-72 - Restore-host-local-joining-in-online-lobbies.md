---
id: TASK-72
title: Restore host-local joining in online lobbies
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-08 17:18'
updated_date: '2026-05-08 17:27'
labels:
  - multiplayer
  - runtime
  - frontend
  - bug
dependencies: []
references:
  - app/pages/lobby/host.vue
  - app/components/lobby/LobbyShell.vue
  - app/game/multiplayer/room.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/runtime/keyboard-input.ts
  - tests/game-multiplayer-room.test.ts
  - tests/public-lobby.test.ts
documentation:
  - docs/gameplay.md
  - docs/protocol.md
  - docs/visual-language.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - app/game/multiplayer/room.ts
  - app/pages/lobby/host.vue
  - docs/gameplay.md
  - docs/protocol.md
  - docs/visual-language.md
  - tests/game-multiplayer-room.test.ts
  - tests/public-lobby.test.ts
priority: high
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the online host lobby so the host computer can still claim local fighters from keyboard, mouse, or gamepads before Start Game. Zero local fighters must remain valid, online joiners must remain unbounded active fighters, and match start must include both host-local and online player ids.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The host lobby shows host-computer local player slots that can be claimed by local input while still allowing zero local players.
- [x] #2 Start Game includes active host-local player ids plus all online player ids in simulation and match-start state.
- [x] #3 Online player preview and overflow behavior remain based on online joiners, not local host slots.
- [x] #4 Guests receive lobby state that includes host-local players as host-role players and online players as guest-role players.
- [x] #5 Docs and focused tests cover host-local joining in online lobbies; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Restored host-computer local joining in online lobbies. The host lobby now runs the local input runtime, claims keyboard/mouse/gamepad input into local player slots, shows those slots separately from online players, and passes host-local player ids into room simulation, guest lobby state, and match.start activePlayerIds alongside unbounded online players. Updated canonical gameplay/protocol/visual docs and covered the local+online start path with focused tests. Verified lint, typecheck, full tests, whitespace check, and local Worker SSR smoke for the Host Computer panel.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
