---
id: TASK-59
title: Improve pickup readability and grenade bounce behavior
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 16:02'
updated_date: '2026-05-06 16:11'
labels:
  - gameplay
  - rendering
  - weapons
  - threejs
  - simulation
dependencies: []
documentation:
  - docs/simulation.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/game/simulation/simulation-core.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - tests/game-weapons.test.ts
  - tests/game-rendering.test.ts
modified_files:
  - docs/simulation.md
  - docs/protocol.md
  - docs/visual-language.md
  - app/game/simulation/simulation-core.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - tests/game-weapons.test.ts
  - tests/game-rendering.test.ts
  - >-
    .backlog/tasks/task-59 -
    Improve-pickup-readability-and-grenade-bounce-behavior.md
priority: medium
ordinal: 27000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Increase the readability and arcade style of weapon pickups and crate loot, and change grenade behavior so grenades do not explode on collision. Grenades should remain fuse-driven, bounce off world/enemy collisions with damped movement, and use a visible ground-bounce presentation while preserving authoritative host-owned simulation behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Weapon pickups and crate loot render larger and more readable at combat camera scale without changing pickup radius, pickup amount, or inventory behavior.
- [x] #2 Grenade projectiles no longer explode immediately when colliding with enemies, walls, crates, barrels, or debris; they remain active until their fuse/lifetime expires.
- [x] #3 Grenade collision response reflects and damps projectile velocity so grenades visibly bounce/deflect instead of passing through or detonating on contact.
- [x] #4 Grenade in-flight presentation reads as a bouncing object over the ground instead of a single smooth arc.
- [x] #5 Canonical docs describe the updated pickup readability and fuse-driven bouncing grenade behavior.
- [x] #6 Focused simulation/rendering tests cover larger pickup presentation and non-impact grenade bounce behavior; local validation passes or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update canonical docs to state pickups are intentionally oversized for readability and grenade explosions are fuse-driven; collisions bounce/deflect grenades rather than detonating them.
2. Renderer pass: increase pickup world scale/shadow and enlarge pickup model geometry, especially shotgun/grenade/ammo loot; update grenade projectile visual height to a damped bounce over the ground instead of one smooth arc.
3. Simulation pass: change grenade projectile collision handling so grenades reflect/dampen velocity on collisions and remain active until lifetime expiry; keep pistol/shotgun impact behavior unchanged.
4. Tests: add rendering assertions for larger pickup bounds and grenade bounce-height presentation; add weapon/simulation assertions that a grenade collision does not emit explosion/remove the projectile and that velocity changes/damps.
5. Verify with focused tests, browser screenshots for pickup readability, lint, typecheck, full test suite, and git diff whitespace check.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Weapon and crate loot pickups now render as intentionally oversized arcade objects with larger Three.js pickup geometry, larger shadows, and a higher render scale while keeping pickup radius and inventory behavior unchanged. Grenades now bounce on collisions by reflecting and damping their velocity, stay active until their fuse/lifetime expires, and render with a damped ground-bounce height instead of a single smooth arc. Updated canonical simulation/protocol/visual-language docs and added focused rendering and simulation tests. Verified with lint, typecheck, full tests, and git diff whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
