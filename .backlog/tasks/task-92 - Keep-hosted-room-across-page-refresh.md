---
id: TASK-92
title: Keep hosted room across page refresh
status: Done
assignee:
  - Codex
created_date: '2026-05-31 11:22'
updated_date: '2026-05-31 11:38'
labels:
  - lobby
  - multiplayer
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/protocol.md
modified_files:
  - app/pages/lobby/host.vue
  - app/pages/index.vue
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/signaling.ts
  - server/cloudflare/signaling/worker-routing.ts
  - server/cloudflare/signaling/room.ts
  - tests/game-multiplayer-room.test.ts
  - tests/signaling-room.test.ts
priority: medium
ordinal: 60000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refreshing the host lobby should keep the browser's current hosted room instead of creating a new invite code. The browser should start a fresh room only when the player intentionally leaves the room or starts hosting from the home page again.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Refreshing `/lobby/host` reopens the same current hosted room for the same browser session when the room is still resumable.
- [x] #2 The host lobby stores the current hosted room after creation and clears it when the player intentionally starts a fresh host room.
- [x] #3 Only the browser session that owns the hosted room can resume that room as host; a different browser session is rejected.
- [x] #4 An accidental host disconnect or page refresh does not promote another player to host.
- [x] #5 When the host intentionally uses Leave Room in the lobby, the host's same-computer fighters leave and the first connected online player is promoted to host; if no online players are present, the room closes.
- [x] #6 Home-page Host/Host a Room actions intentionally start a fresh room instead of reusing the saved one.
- [x] #7 Tests cover hosted-room persistence, intentional fresh-room creation, original-host ownership, no automatic promotion, and lobby-only host promotion.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Store the current hosted-room id in browser localStorage and make `createHostRoomClient` reopen create-intent signaling with that room id when present.
2. Let create-intent signaling target a requested room id, while the Durable Object only resumes host ownership for the stored host browser session.
3. Treat host refresh/page close as a suspended lobby host: no automatic guest promotion, and the original host peer id is preserved so guests can reconnect when that browser resumes.
4. Treat the host's visible Leave Room action as an intentional lobby handoff: remove that host and host-computer fighters, promote the first online guest browser to host, and keep the room closing until the promoted browser opens `/lobby/host`; close the room if there is no online guest.
5. Add client handling for lobby-only host promotion by saving the room id for the promoted guest and moving them to the host lobby route; notify remaining guests that the host peer changed so they can reconnect to the promoted host.
6. Make home-page host actions intentionally start fresh and update docs/tests for refresh persistence, ownership rejection, no automatic promotion, and lobby-only host handoff; then run lint, typecheck, tests, and format checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented lobby-only host persistence and handoff. Host refresh/page close now suspends the lobby room without promoting a guest; create-intent signaling can target a saved room id and only the matching host browser session can resume it. Intentional host Leave Room promotes the first connected guest before match start, asks remaining guests to reconnect to the promoted host peer, and removes the previous host's local fighters with the old host browser.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented hosted-room persistence across refresh and lobby-only host handoff. The host client now stores the current room id, refreshes reopen that room for the original browser session, and homepage Host actions intentionally start fresh. Signaling now distinguishes accidental host disconnects from intentional Leave Room: accidental disconnects suspend the room for the original host, while intentional lobby leave promotes the first online guest or closes the room if no guest exists. Guest clients can accept host promotion and remaining guests reconnect to the promoted host peer. Updated gameplay/protocol docs and added coverage for storage, resume ownership, no automatic promotion, intentional promotion, and public lobby plumbing.

Validation: `bunx vitest run tests/public-lobby.test.ts tests/game-multiplayer-room.test.ts tests/signaling-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, `bun run format:check`, and `git diff --check` passed. Browser smoke test confirmed a real hosted room keeps the same room code after reload.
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
