---
id: TASK-107.3
title: Build the Bevy presentation and browser player experience
status: To Do
assignee: []
created_date: '2026-07-10 22:50'
labels: []
dependencies: []
parent_task_id: TASK-107
ordinal: 132000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the Bevy-owned canvas presentation and the Nuxt/Vue home, ready room, lobbies, arena, pause, results, room-ended, and unsupported-network views. Wire keyboard, mouse, touch, and up to sixteen gamepads through the authority bridge and retain the approved industrial visual language.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Local play supports one through sixteen fighters with camera framing, compact HUD, controls, pause, results, and restart
- [ ] #2 Bevy presentation consumes immutable snapshots and events and never mutates authoritative simulation state
- [ ] #3 All required views use player-facing copy and work on desktop and touch layouts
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
