---
id: TASK-12
title: Connect invite links to multiplayer rooms
status: To Do
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 20:24'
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
- [ ] #1 A host can create a room from the lobby and receive a shareable invite link.
- [ ] #2 A guest opening an invite link can join the room and reach the host through the signaling flow according to the canonical protocol doc.
- [ ] #3 Host and guest browsers establish WebRTC DataChannels and transition to ready or connected states visible in the lobby UI.
- [ ] #4 The host can start a match once room readiness conditions from the gameplay docs are met.
- [ ] #5 Player-facing connection, disconnect, room-not-found, and host-left messages use plain language and avoid unnecessary networking internals.
- [ ] #6 End-to-end browser validation covers at least one host and one guest connecting through the local or deployed signaling path.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
