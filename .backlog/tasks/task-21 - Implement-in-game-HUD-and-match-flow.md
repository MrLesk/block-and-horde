---
id: TASK-21
title: Implement in-game HUD and match flow
status: To Do
assignee: []
created_date: '2026-04-24 20:21'
labels:
  - game
  - hud
  - ux
milestone: m-0
dependencies:
  - TASK-1
  - TASK-4
  - TASK-5
  - TASK-6
  - TASK-7
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8700
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the in-game player interface and match lifecycle controls for the first playable version. This task owns the health, ammo, wave, status, pause, restart, and end-state surfaces that make the local game understandable while keeping implementation details out of player-facing copy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The in-game HUD shows the player information needed for the first playable combat loop, including health, weapon or ammo state, wave or enemy pressure, and match status.
- [ ] #2 Pause, resume, restart, failure, and match-end UI states are implemented according to the gameplay docs.
- [ ] #3 Player-facing HUD and flow copy uses player language and avoids unnecessary networking or backend terminology.
- [ ] #4 The HUD reads from simulation or session state and does not drive authoritative gameplay decisions directly.
- [ ] #5 Tests cover HUD state mapping and match-flow UI transitions where practical.
- [ ] #6 Lint, typecheck, and tests pass locally or any limitation is recorded in the task final summary.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
