---
id: TASK-100.2
title: Make Lightyear room gameplay the only runtime state path
status: To Do
assignee:
  - Codex
created_date: '2026-05-31 21:31'
labels:
  - architecture
  - multiplayer
  - runtime
dependencies:
  - TASK-100.1
documentation:
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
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
- [ ] #1 Room peer-session code does not branch into a supported JSON gameplay input/snapshot path for current browser rooms.
- [ ] #2 Tests cover host and guest gameplay state over the Lightyear raw-link path instead of relying on a non-Bevy runtime session fallback.
- [ ] #3 Protocol documentation presents binary Lightyear gameplay state as the single current room gameplay path.
- [ ] #4 Control-channel JSON remains limited to lobby, lifecycle, events, health, and session control messages.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
