---
id: TASK-12
title: Connect invite links to multiplayer rooms
status: Done
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 23:25'
labels:
  - networking
  - lobby
  - ux
milestone: MVP foundation
dependencies:
  - TASK-4
  - TASK-10
  - TASK-11
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Wire the player lobby surfaces, Cloudflare signaling, and browser peer sessions into an end-to-end room flow. Players should be able to host a room, share an invite link, join as guests, connect to the host, and start a cooperative match through the website.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A host can create a room from the lobby and receive a shareable invite link.
- [x] #2 A guest opening an invite link can join the room and reach the host through the signaling flow according to the canonical protocol doc.
- [x] #3 Host and guest browsers establish WebRTC DataChannels and transition to ready or connected states visible in the lobby UI.
- [x] #4 The host can start a match once room readiness conditions from the gameplay docs are met.
- [x] #5 Player-facing connection, disconnect, room-not-found, and host-left messages use plain language and avoid unnecessary networking internals.
- [x] #6 End-to-end browser validation covers at least one host and one guest connecting through the local or deployed signaling path.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, docs/stack.md, docs/protocol.md, docs/gameplay.md, existing lobby pages, signaling coordinator, and TASK-10/TASK-11 outputs.
2. Add client-side room/signaling orchestration that creates or joins a room over the Cloudflare WebSocket endpoint, exchanges SDP/ICE, and constructs the TASK-11 peer sessions.
3. Wire host and invite lobby routes to real room state: invite link creation, guest join, readiness, connection state, host start conditions, and player-facing disconnect/error outcomes.
4. Keep player copy plain and avoid exposing WebRTC/ICE/TURN/Durable Object/signaling terminology on player-facing UI.
5. Add tests for lobby/invite state and signaling/session orchestration with fake WebSocket/RTCPeerConnection surfaces where practical, plus browser validation for at least one host+guest local flow if feasible.
6. Update canonical docs only if the implemented room flow clarifies current product behavior, then run lint, typecheck, tests, and relevant validation before finalization.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-12 L2 context brief: reviewed AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution, docs/stack.md, docs/protocol.md, docs/gameplay.md, TASK-10/TASK-11/TASK-18 records, server/cloudflare/signaling/*, app/game/multiplayer/protocol.ts/session.ts, lobby host/invite pages, LobbyShell.vue, game runtime/local playable, and current lobby tests. Patterns to follow: strict exact-key protocol parsing before side effects, Cloudflare relay-only boundary, host-created DataChannels via TASK-11, fake socket/channel test surfaces, player-facing copy without WebRTC/ICE/TURN/Durable Object/signaling/backend terms. Reusable pieces: RoomSignalingCoordinator protocol endpoint at /api/signaling, createHostDataChannels/createHostPeerSession/createGuestPeerSession, createLocalPlayableSimulationConfig/createGameSimulation. Main risks: /game runtime is still local-only, so TASK-12 should prove lobby room creation/join/readiness/start signaling without pretending multiplayer rendering is already integrated; room ids are case-sensitive and must replace the old EMBER-27 placeholder.

Implemented TASK-12 room orchestration and lobby wiring. Added app/game/multiplayer/signaling.ts for strict client-side signaling message parsing and explicit intent WebSocket URLs, app/game/multiplayer/room.ts for host/guest room clients, and wired app/pages/lobby/host.vue, app/pages/invite/[roomCode].vue, and LobbyShell.vue to live room snapshots/actions. Updated server/cloudflare/signaling/worker-entry.ts to require explicit intent=create or intent=join instead of deriving intent from roomId, and updated docs/setup.md accordingly.

Validation passed: focused room/lobby/signaling/session/protocol tests, pnpm lint, pnpm typecheck, full pnpm test, pnpm validate:cloudflare, git diff --check, and a local Worker WebSocket smoke against wrangler dev at localhost:8788 for explicit create/join signaling. Browser automation for AC #6 could not be completed in this session: Browser plugin reported no IAB backend, Chrome DevTools list_pages timed out, and Playwright is not installed. TASK-12 remains In Progress pending a real two-page browser host/guest smoke through the local or deployed signaling path.

Supervisor review follow-up completed: removed the fixed `/invite/ember-27` public CTA because it is not a canonical room id under TASK-12 validation. The public page now tells guests to use the room link from their host, and tests assert the invalid fixed invite is absent. Re-validation after this fix passed: `pnpm test tests/game-multiplayer-room.test.ts tests/public-lobby.test.ts tests/signaling-room.test.ts tests/game-multiplayer-session.test.ts tests/game-multiplayer-protocol.test.ts`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm validate:cloudflare`, and `git diff --check`.

Supervisor browser validation completed against the built Cloudflare Worker preview at http://localhost:8787 using two isolated Chrome browser contexts. The host created a room and invite link, the guest joined as player 2 through the invite URL, WebRTC DataChannels opened, Ready enabled for the guest, the host saw Player 2 ready, and Start match moved both lobbies to "The match is starting." A first headless run exposed Chrome mDNS host-candidate resolution failures in the harness; relaunching headless Chrome with local IP candidates exposed made a raw WebRTC pair connect and the TASK-12 app flow passed. Final validation passed: `pnpm validate` and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Connected real invite links to host-authoritative multiplayer room setup. Host and invite lobby pages now create or join Cloudflare signaling rooms with explicit connection intent, exchange SDP/ICE, establish TASK-11 WebRTC DataChannels, expose readiness/start state through player-facing lobby UI, and use plain copy for connection outcomes. Added strict client-side signaling parsing, room orchestration tests, public lobby assertions, and setup docs for the explicit signaling URL contract. Verification passed with focused multiplayer/signaling/lobby tests, full `pnpm validate`, `git diff --check`, and a two-browser-context local Worker smoke covering host invite creation, guest join, readiness, and match start.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
