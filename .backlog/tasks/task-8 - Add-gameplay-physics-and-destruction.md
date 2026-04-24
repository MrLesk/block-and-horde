---
id: TASK-8
title: Add gameplay physics and destruction
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - game
  - physics
  - rapier
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-5
  - TASK-6
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Integrate Rapier 2D into the authoritative simulation for gameplay-relevant collisions, knockback, breakables, barrels, and dynamic debris. The host browser remains the authority for physics outcomes; clients may later add cosmetic-only effects that do not affect gameplay.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Rapier 2D WASM is loaded through the game runtime without breaking server-side rendering or Nuxt build behavior.
- [ ] #2 The authoritative simulation uses fixed-step physics for player, enemy, projectile, wall, breakable, barrel, and debris interactions defined by the gameplay docs.
- [ ] #3 Explosions and knockback produce gameplay state that can be rendered and serialized consistently by the host.
- [ ] #4 Breakable objects can transition from intact to broken state with any gameplay-relevant debris represented in simulation state.
- [ ] #5 Purely cosmetic particles or debris are explicitly separated from gameplay-relevant physics state.
- [ ] #6 Tests cover collision categories, knockback/explosion effects, breakable transitions, and fixed-step integration behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
