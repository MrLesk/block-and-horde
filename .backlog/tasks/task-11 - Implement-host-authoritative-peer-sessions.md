---
id: TASK-11
title: Implement host-authoritative peer sessions
status: To Do
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 20:24'
labels:
  - networking
  - webrtc
  - game
milestone: MVP foundation
dependencies:
  - TASK-6
  - TASK-9
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add the browser-side multiplayer session layer using WebRTC DataChannels according to the canonical protocol docs. The host browser should run the authoritative simulation and guests should send input commands, receive host snapshots/events, predict their own player movement where appropriate, and interpolate remote state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The browser client can create host and guest peer session roles over WebRTC DataChannels according to the canonical protocol doc.
- [ ] #2 Guests send input commands to the host, and the host applies those commands through the authoritative simulation core.
- [ ] #3 The host sends compact snapshots and important gameplay events to guests at the cadence defined by the protocol doc.
- [ ] #4 Guests interpolate host-owned state and reconcile their own predicted movement when host state differs.
- [ ] #5 The session layer handles peer join, ready, start, input, snapshot, event, pause, disconnect, and match-end messages according to the canonical protocol doc.
- [ ] #6 Tests cover message encoding and decoding, session state transitions, and host or guest protocol behavior without requiring a real remote peer where practical.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
