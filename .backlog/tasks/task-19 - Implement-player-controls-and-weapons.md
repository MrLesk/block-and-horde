---
id: TASK-19
title: Implement player controls and weapons
status: To Do
assignee: []
created_date: '2026-04-24 20:21'
labels:
  - game
  - controls
  - combat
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
ordinal: 8500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the first playable player-control and weapon behavior on top of the simulation, rendering, and physics foundation. This task owns the player-facing combat controls and weapon outcomes, not enemy wave design or final vertical-slice integration.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A local player can move, aim, fire, and switch or use the first defined weapons according to the gameplay docs.
- [ ] #2 Weapon behavior produces simulation state for projectiles, hit detection, damage, recoil or knockback where defined, ammo or cooldown state, and relevant gameplay events.
- [ ] #3 The renderer and HUD can display player movement, aiming direction, firing, weapon state, and combat feedback without driving gameplay state.
- [ ] #4 Controls are documented in the relevant player-facing or gameplay docs.
- [ ] #5 Tests cover input-to-command mapping, weapon state transitions, damage outcomes, and any documented ammo or cooldown rules.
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
