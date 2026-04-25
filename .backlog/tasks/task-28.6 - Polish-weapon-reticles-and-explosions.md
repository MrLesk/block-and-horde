---
id: TASK-28.6
title: Polish weapon reticles and explosions
status: To Do
assignee: []
created_date: '2026-04-25 21:52'
labels:
  - rendering
  - weapons
  - effects
milestone: m-0
dependencies:
  - TASK-28.1
  - TASK-28.4
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - tests/game-rendering.test.ts
  - tests/game-weapons.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve the presentation of weapon aiming, projectile feedback, muzzle effects, and explosions so they feel intentional and readable in the larger arena. Keep reticles/effects renderer-owned and derived from host-authored weapon/simulation state, with no duplicate gameplay authority in Pixi.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Pistol, shotgun, and grenade reticles are visually distinct, stable while moving, and readable over the arena art.
- [ ] #2 Muzzle flashes, projectile trails or impacts, and explosions have richer layered presentation without changing damage, collision, or host authority.
- [ ] #3 Explosion presentation includes a clear blast core/radius/debris moment and remains bounded for performance.
- [ ] #4 Focused rendering tests cover reticle/effect entity generation, lifetimes, layering, and non-mutating snapshot behavior.
- [ ] #5 Canonical visual/gameplay docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
