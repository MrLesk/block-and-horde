---
id: TASK-73
title: Fix unified lobby roster and host start regression
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-08 17:49'
updated_date: '2026-05-08 17:59'
labels:
  - multiplayer
  - runtime
  - frontend
  - bug
dependencies: []
references:
  - app/components/lobby/LobbyShell.vue
  - app/pages/lobby/host.vue
  - app/game/multiplayer/room.ts
  - app/game/runtime/keyboard-input.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-runtime.test.ts
  - tests/public-lobby.test.ts
documentation:
  - docs/gameplay.md
  - docs/protocol.md
  - docs/visual-language.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - app/game/multiplayer/room.ts
  - app/game/runtime/keyboard-input.ts
  - app/pages/lobby/host.vue
  - docs/gameplay.md
  - docs/visual-language.md
  - tests/game-multiplayer-room.test.ts
  - tests/game-runtime.test.ts
  - tests/public-lobby.test.ts
priority: high
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the online host lobby regression so local and online players appear in one roster, mouse only claims a local player from right-click movement, and Start Game reliably starts rooms with zero, local-only, online-only, or mixed active players.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Lobby player squares are a unified roster that mixes host-local and online players; online overflow still exposes the full online list after the first sixteen displayed squares.
- [x] #2 Mouse input does not claim a local player from left click or scroll; it claims only while right mouse movement input is pressed.
- [x] #3 Start Game works for zero-player, local-only, online-only, and mixed host-local plus online rooms.
- [x] #4 Match start activePlayerIds and guest lobby state include the same active roster semantics used by the lobby UI.
- [x] #5 Docs and focused tests cover the unified roster, mouse right-click claiming, and start behavior; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Restore a single lobby roster contract in `app/game/multiplayer/room.ts`: `players` is the unified active roster for host-local and online players, ordered with local host players first and online guests after them. Keep online guests unbounded and use the first 16 only at the UI display layer.
2. Update `app/components/lobby/LobbyShell.vue` to render one player grid with one open placeholder while fewer than 16 entries are visible, and keep the overflow affordance/panel after the first 16 players instead of separate host/online panels.
3. Change mouse device activity in `app/game/runtime/keyboard-input.ts` so left click and scroll do not claim a local seat; right mouse down remains the claim signal while left click/scroll still work after the mouse player exists.
4. Loosen host lobby keyboard start handling in `app/pages/lobby/host.vue` so Start Game can run with zero local players.
5. Update focused tests for the unified roster, guest lobby state, activePlayerIds, mouse claiming, and zero/local/online/mixed start paths. Update canonical docs that currently describe split local/online lobby panels.
6. Run lint, typecheck, tests, and whitespace validation; mark acceptance criteria/DoD and commit/push the task with code/docs together.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the unified lobby roster by removing `localPlayers` from the public room snapshot and making `players` carry host-local plus online active players. Host-local players remain internal room state for simulation/input, but UI and guest snapshots now use one roster. Mouse device activity now comes only from right mouse down, so left click and wheel no longer claim the mouse player while still preserving fire/switch input after the mouse player exists. Host lobby start key handling no longer requires an active local player.

Validation passed: focused `bun test tests/public-lobby.test.ts tests/game-runtime.test.ts tests/game-multiplayer-room.test.ts`; `bun run lint`; `bun run typecheck`; `bun run test` with 18 files / 154 tests; `git diff --check`; local SSR smoke of `http://127.0.0.1:8787/lobby/host` confirmed a single Players panel, one placeholder, no Host Computer split panel, and right-mouse placeholder copy.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Restored the online lobby to a single active player roster. `MultiplayerRoomSnapshot.players` now contains host-local and online players together, the lobby renders one grid with a single next-player placeholder and overflow affordance, and guest lobby state matches the same roster semantics used for `match.start` activePlayerIds.

Fixed mouse claiming so left click and scroll no longer activate the mouse device for seat assignment; right mouse down is the only mouse claim signal, while left click firing and wheel weapon switching remain available once the mouse player exists. Start handling now supports zero local players from both the button path and start-key path.

Updated canonical gameplay/visual docs and focused tests for unified roster behavior, zero/local/online/mixed match starts, activePlayerIds, and mouse right-click claiming. Validation passed: focused lobby/runtime/multiplayer tests, lint, typecheck, full unit tests, whitespace check, and local `/lobby/host` SSR smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
