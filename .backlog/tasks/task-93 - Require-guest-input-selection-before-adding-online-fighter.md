---
id: TASK-93
title: Require guest input selection before adding online fighter
status: Done
assignee:
  - Codex
created_date: '2026-05-31 11:49'
updated_date: '2026-05-31 12:28'
labels:
  - lobby
  - multiplayer
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/protocol.md
  - docs/visual-language.md
modified_files:
  - app/assets/css/main.css
  - app/components/lobby/LobbyShell.vue
  - 'app/pages/invite/[roomCode].vue'
  - app/game/multiplayer/protocol.ts
  - app/game/multiplayer/session.ts
  - app/game/multiplayer/room.ts
  - scripts/multi-client-smoke.mjs
  - tests/public-lobby.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-multiplayer-protocol.test.ts
  - tests/game-multiplayer-session.test.ts
  - docs/gameplay.md
  - docs/protocol.md
  - docs/setup.md
  - docs/simulation.md
  - docs/stack.md
  - docs/visual-language.md
priority: high
ordinal: 61000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Joining a room should not immediately create a visible online fighter with unknown input. A guest should enter the lobby, choose an input on their computer, and only then appear as an active online fighter. Host and guest lobby copy should use player-facing labels, and fighter badges should use P-number labels consistently.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A newly joined guest is not shown as an active fighter until they confirm an input device on their computer.
- [x] #2 The guest lobby shows input-choice affordances before selection and shows the guest's selected input icon after selection.
- [x] #3 The host lobby still shows online guests with an online icon, not their input type.
- [x] #4 Confirmed fighters use sequential P-number badges based on the active roster order regardless of whether they joined from the host computer or another browser.
- [x] #5 Open/unconfirmed input slots do not show P-number badges before a fighter is confirmed.
- [x] #6 Lobby headings read Host Lobby and Guest Lobby, not Host Room or Room Lobby.
- [x] #7 Tests and canonical docs cover the guest input selection model and label rules.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a lobby-level guest input message on the existing reliable control DataChannel so guests can publish their selected local control kind before the match starts.
2. Reuse the host lobby input-detection pattern in the guest invite page: show input choices, detect the first valid local input, and call the guest room client with the selected control kind/device label.
3. Keep joined-but-unclaimed guests out of the active fighter roster and out of `canStart`; register/activate the online fighter only after the guest input is confirmed.
4. Update roster presentation rules: unconfirmed/open slots have no P badge, confirmed fighters use sequential P1, P2, ... from the active roster order no matter where they joined from, the current guest sees their selected input icon, and the host still sees online guests with the online icon.
5. Rename visible headings to Host Lobby / Guest Lobby and update docs/tests for the new guest selection behavior and label rules.
6. Validate with targeted multiplayer/lobby tests, then lint, typecheck, full tests, format check, and a browser smoke test.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented guest-side input selection before online fighters become active. Guests now enter the lobby unclaimed, choose a local control, then appear in the shared roster; hosts see online guests with the online icon while guests see their own selected input. Confirmed fighters now use sequential P-number badges by active roster order, open slots stay unnumbered, and lobby headings/copy use Host Lobby and Guest Lobby. Updated protocol/session/room behavior, docs, tests, and the multi-client smoke to cover the new model.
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
