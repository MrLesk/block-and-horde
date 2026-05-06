---
id: TASK-68
title: Polish arena props and spawn breakables over time
status: Done
assignee: []
created_date: '2026-05-06 21:18'
labels:
  - gameplay
  - rendering
  - simulation
dependencies: []
modified_files:
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - app/game/simulation/simulation-core.ts
  - docs/gameplay.md
  - docs/simulation.md
  - tests/game-rendering.test.ts
  - tests/game-simulation.test.ts
priority: medium
ordinal: 36000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve the remaining procedural arena prop models as a cohesive stylized set and make the host simulation periodically add random crate and barrel props during a running match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Crate, barrel, debris, wall, entrance, and spawn-marker prop models read as cohesive stylized game assets at normal combat zoom.
- [x] #2 The running match simulation periodically adds crates and barrels over time using deterministic host-owned logic, not renderer-only randomness.
- [x] #3 Spawned breakable props are authoritative arena objects with physics, health, snapshots, and stable ids.
- [x] #4 Timed breakable spawning respects existing object/body budgets and avoids obvious invalid areas such as walls, entrances, the central spawn area, and immediate player space.
- [x] #5 Gameplay and simulation docs describe the timed crate/barrel spawning rule.
- [x] #6 Focused tests cover timed breakable spawning and the barrel one-shot behavior remains intact.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->

## Final Summary

Polished the remaining procedural arena props and added deterministic host-owned timed crate/barrel spawning after a run has been active for 360 ticks, repeating every 480 ticks while respecting active prop, wall, spawn, player, and enemy clearances. Updated gameplay and simulation docs, added focused simulation coverage for timed spawns and the prop cap, and repaired a parallel projectile-rendering lint/typecheck break so validation could complete.

Verification: `bun test tests/game-simulation.test.ts`, `bun test tests/game-rendering.test.ts`, `bun test tests/game-enemies.test.ts`, `bun run lint`, `bun run typecheck`, and `bun run test`.
