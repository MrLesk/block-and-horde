---
id: TASK-94
title: Keep lobby input placeholders and stable roster positions
status: Done
assignee: []
created_date: '2026-05-31 12:46'
updated_date: '2026-05-31 12:54'
labels:
  - lobby
  - multiplayer
  - bug
dependencies: []
modified_files:
  - app/components/lobby/LobbyShell.vue
  - app/game/multiplayer/room.ts
  - scripts/multi-client-smoke.mjs
  - tests/game-multiplayer-room.test.ts
  - tests/public-lobby.test.ts
  - docs/gameplay.md
  - docs/protocol.md
  - docs/visual-language.md
priority: high
ordinal: 62000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Guest lobby input choices should remain visible after a guest selects one input, and active roster positions should be stable by fighter admission order. Adding a later host-local fighter must not replace or reorder an existing online fighter; when a fighter leaves, later fighters shift forward by one position.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Guest lobby still shows remaining input placeholders after the current guest selects an input.
- [x] #2 Adding a host-local fighter after an online fighter does not replace or reorder the online fighter's P-number position.
- [x] #3 Roster positions are assigned by active fighter admission order and remain stable until a fighter leaves.
- [x] #4 When a fighter leaves, later active fighters shift forward by one P-number position.
- [x] #5 Tests and docs cover stable roster position behavior and guest placeholder visibility.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed lobby roster ordering and guest input placeholders. The host now owns an explicit active fighter order so later host-local players append after existing online fighters instead of replacing or renumbering them; removing a local fighter shifts later fighters forward. Lobby cards render active fighters in snapshot order, then available input placeholders, and guest lobbies keep remaining input choices visible after the current guest selects one. Updated docs, focused tests, and the multi-client smoke helper.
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
