---
id: TASK-95
title: Keep host and guests in sync when starting match
status: Done
assignee: []
created_date: '2026-05-31 13:38'
updated_date: '2026-05-31 13:46'
labels:
  - lobby
  - multiplayer
  - bug
dependencies: []
modified_files:
  - app/game/multiplayer/room.ts
  - tests/game-multiplayer-room.test.ts
  - scripts/multi-client-smoke.mjs
priority: high
ordinal: 63000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Starting a room must be transactional from the player's point of view: the host should leave the lobby and mount the host runtime before guests enter the match, so the host advances simulation frames and guests can move. A start failure must not leave guests in-game while the host stays in the lobby.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pressing Start Match moves the host out of the lobby into the running match view.
- [x] #2 Guests do not receive match start before the host room snapshot is marked started.
- [x] #3 A thrown guest start or snapshot publish cannot leave the host in lobby while guests are in game.
- [x] #4 Tests cover host snapshot transition before outbound guest match.start messages.
- [x] #5 Multi-client smoke validates the reported order: online guest joins first, host-local fighter joins second, then both host and guest mount the arena after Start Match.
<!-- AC:END -->



## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the match-start ordering that could leave guests in the game while the host stayed in the lobby. The host now starts the simulation and updates its room snapshot to `started` before sending `match.start` to guests, and lobby sync paths no longer overwrite started/ended/error room state. Added a regression assertion that the host observes `started` before guests, and expanded the multi-client smoke to cover the reported order: online guest joins first, host-left local fighter joins second, then Start Match mounts both arenas. No docs changed because TASK-94 already documents stable roster/start behavior.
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
