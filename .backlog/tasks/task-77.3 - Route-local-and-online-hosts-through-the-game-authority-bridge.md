---
id: TASK-77.3
title: Route local and online hosts through the game authority bridge
status: To Do
assignee: []
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:24'
labels:
  - runtime
  - multiplayer
  - wasm
dependencies:
  - TASK-77.2
documentation:
  - docs/protocol.md
  - docs/simulation.md
parent_task_id: TASK-77
priority: high
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update local offline play and online host play so the UI sends input commands into the same authority boundary and renders snapshots/events returned by that boundary. The local browser authority and host-browser multiplayer authority should look like the same server-facing contract to the TypeScript UI and networking layers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The standalone local game flow drives gameplay only through the authority bridge contract.
- [ ] #2 Online host gameplay drives the same authority bridge contract and publishes the returned snapshots/events to guests.
- [ ] #3 Guest clients continue to send input and render host-authored snapshots without gaining gameplay authority.
- [ ] #4 Pause, resume, end, restart, health diagnostics, HUD, audio cues, and rendering read from the bridge snapshots/events.
- [ ] #5 Tests cover local offline play and host/guest multiplayer flows through the shared boundary.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
