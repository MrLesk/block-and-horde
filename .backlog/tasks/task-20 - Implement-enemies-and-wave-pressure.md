---
id: TASK-20
title: Implement enemies and wave pressure
status: To Do
assignee: []
created_date: '2026-04-24 20:21'
labels:
  - game
  - enemies
  - waves
milestone: m-0
dependencies:
  - TASK-1
  - TASK-6
  - TASK-7
  - TASK-8
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8600
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the first playable enemy and wave behavior on top of the simulation, rendering, and physics foundation. This task owns enemy spawning, pursuit, attack pressure, wave pacing, and enemy interactions with gameplay physics.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Enemies spawn and pursue players according to the gameplay docs.
- [ ] #2 Enemies can damage players and respond to weapon hits, explosions, knockback, obstacles, and breakables according to the gameplay docs.
- [ ] #3 Wave progression has documented pacing, escalation, spawn limits, and failure or continuation behavior.
- [ ] #4 Enemy and wave state is represented in simulation state and can be rendered without Pixi display objects driving gameplay decisions.
- [ ] #5 Tests cover spawn rules, pursuit or targeting rules, damage interactions, wave progression, and entity budget behavior where defined.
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
