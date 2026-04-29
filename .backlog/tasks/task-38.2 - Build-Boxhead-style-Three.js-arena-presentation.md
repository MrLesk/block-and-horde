---
id: TASK-38.2
title: Build Boxhead-style Three.js arena presentation
status: To Do
assignee: []
created_date: '2026-04-29 17:32'
labels:
  - rendering
  - gameplay
  - visual-design
dependencies:
  - TASK-38.1
documentation:
  - docs/visual-language.md
  - docs/gameplay.md
modified_files:
  - app/game/rendering/three-renderer.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/types.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-38
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the playable game scene in Three.js with an orthographic camera and simple original low-poly/blocky meshes. Characters and enemies must rotate around a vertical axis from simulation aim/movement, while props, walls, pickups, projectiles, explosions, and shadows read as a cohesive Boxhead-inspired arena without copying protected Boxhead assets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Players and enemies are built from simple 3D mesh groups with heads, torsos, feet/arms, and weapon geometry, and rotate around the vertical axis from authoritative simulation direction.
- [ ] #2 Crates, barrels, walls, floor, entrance markers, pickups, projectiles, muzzle flashes, explosions, hit sparks, and debris are represented by readable Three.js geometry/materials, not flat rotated character sprites.
- [ ] #3 The Three.js camera frames the existing local co-op camera target/subjects and produces the intended fixed oblique/orthographic perspective.
- [ ] #4 Renderer presentation remains derived from simulation snapshots/events and does not mutate gameplay state or move authority out of Rapier/simulation.
- [ ] #5 Automated rendering tests cover actor yaw, mesh presence categories, and camera framing contracts where practical.
- [ ] #6 Lint, typecheck, tests, and docs pass before completion.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
