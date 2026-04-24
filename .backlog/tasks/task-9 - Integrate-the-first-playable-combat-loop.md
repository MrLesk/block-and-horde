---
id: TASK-9
title: Integrate the first playable combat loop
status: To Do
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 20:23'
labels:
  - game
  - vertical-slice
  - gameplay
milestone: MVP foundation
dependencies:
  - TASK-19
  - TASK-20
  - TASK-21
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Assemble the local playable version of Block & Horde from the completed runtime, simulation, renderer, physics, player-combat, enemy-wave, and HUD pieces. This task owns final single-browser integration and verification for the first playable local arena before networking is layered on.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A player can start a local match from the game route and control their character in a playable arena.
- [ ] #2 Player controls, weapons, enemies, waves, pickups, breakables, barrels, knockback, explosions, HUD, pause, failure, and restart states work together in one local playable flow.
- [ ] #3 The local combat loop remains host-authoritative in structure even when only one browser is running.
- [ ] #4 The integrated game follows the canonical gameplay, visual, physics, and HUD documentation produced by its dependency tasks.
- [ ] #5 Automated tests cover integration-level combat outcomes that are not already covered by lower-level tasks.
- [ ] #6 Browser verification confirms the local game is playable without console errors, and lint, typecheck, and tests pass locally or limitations are recorded in the task final summary.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
