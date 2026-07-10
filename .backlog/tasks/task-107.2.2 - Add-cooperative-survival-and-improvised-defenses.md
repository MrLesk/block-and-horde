---
id: TASK-107.2.2
title: Add cooperative survival and improvised defenses
status: To Do
assignee: []
created_date: '2026-07-10 23:25'
updated_date: '2026-07-10 23:46'
labels: []
dependencies: []
parent_task_id: TASK-107.2
ordinal: 137000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Extend the simulation with multiple fighters, player health, downing, three-second revives, Barricade and Volatile Drum placement, endpoint snapping, exact rejection reasons, build budget, structure damage/destruction, crates, pickups, explosions, chain reactions, and environmental player damage.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One through sixteen same-computer fighters and online authority rosters beyond sixteen share deterministic health, down, revive, failure, and restart behavior without a simulation admission cap
- [ ] #2 Barricade and Volatile Drum placement and destruction implement every canonical validation, budget, snapping, collision, refund, and chain-reaction rule
- [ ] #3 Tests prove pickups, breakables, explosions, friendly-fire boundaries, and no-route-permission placement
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
