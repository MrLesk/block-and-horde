---
id: TASK-100.2
title: Make Lightyear room gameplay the only runtime state path
status: Done
assignee:
  - Codex
created_date: '2026-05-31 21:31'
updated_date: '2026-05-31 22:13'
labels:
  - architecture
  - multiplayer
  - runtime
dependencies:
  - TASK-100.1
documentation:
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - app/game/bevy-core/bevy-lightyear-transport.ts
  - app/game/multiplayer/protocol.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/simulation.md
  - scripts/multi-client-smoke.mjs
  - tests/game-multiplayer-protocol.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-multiplayer-session.test.ts
parent_task_id: TASK-100
priority: high
ordinal: 109000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Tighten the room peer-session contract so browser room gameplay state uses the Lightyear raw-link path as the canonical runtime path and JSON gameplay messages are not maintained as a supported alternative.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Room peer-session code does not branch into a supported JSON gameplay input/snapshot path for current browser rooms.
- [x] #2 Tests cover host and guest gameplay state over the Lightyear raw-link path instead of relying on a non-Bevy runtime session fallback.
- [x] #3 Protocol documentation presents binary Lightyear gameplay state as the single current room gameplay path.
- [x] #4 Control-channel JSON remains limited to lobby, lifecycle, events, health, and session control messages.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed JSON gameplay input/snapshot support from the current room peer-session protocol, made Bevy Lightyear sessions required for host and guest room gameplay, drained guest Lightyear snapshots from binary state-channel packet events, and kept JSON on bh-state-v1 invalid. Updated tests to use Bevy Lightyear factories and binary raw-link traffic as the only gameplay state path.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bevy Lightyear raw-link traffic is now the only current room gameplay state path. The state channel carries binary gameplay packets only; control JSON remains scoped to lobby, lifecycle, event, health, and session messages. Protocol/runtime docs and multiplayer tests now reflect that contract.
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
