---
id: TASK-4
title: Create the public site and lobby shell
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - frontend
  - ux
  - lobby
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the first user-facing website surfaces for players. This task owns the public entry point and lobby shell for hosting and joining rooms. It should not implement the game runtime route, real multiplayer connections, or game simulation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A public entry page introduces Block & Horde and gives players clear paths to host a room or join an invited room.
- [ ] #2 A lobby shell exists for the host path and the guest invite path.
- [ ] #3 The lobby copy is written from the relevant player actor's point of view and avoids unnecessary WebRTC, ICE, TURN, Durable Object, or signaling terminology.
- [ ] #4 The UI is responsive across desktop and mobile viewport sizes, with no overlapping text or controls.
- [ ] #5 The lobby can link or navigate toward the game route once it exists, but this task does not own the client-only game runtime mount.
- [ ] #6 Relevant UI tests or component/page-level validation are added according to the app's established test setup.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
