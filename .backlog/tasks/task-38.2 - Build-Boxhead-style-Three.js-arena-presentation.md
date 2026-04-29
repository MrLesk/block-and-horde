---
id: TASK-38.2
title: Build Boxhead-style Three.js arena presentation
status: Done
assignee:
  - Codex
created_date: '2026-04-29 17:32'
updated_date: '2026-04-29 17:45'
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
- [x] #1 Players and enemies are built from simple 3D mesh groups with heads, torsos, feet/arms, and weapon geometry, and rotate around the vertical axis from authoritative simulation direction.
- [x] #2 Crates, barrels, walls, floor, entrance markers, pickups, projectiles, muzzle flashes, explosions, hit sparks, and debris are represented by readable Three.js geometry/materials, not flat rotated character sprites.
- [x] #3 The Three.js camera frames the existing local co-op camera target/subjects and produces the intended fixed oblique/orthographic perspective.
- [x] #4 Renderer presentation remains derived from simulation snapshots/events and does not mutate gameplay state or move authority out of Rapier/simulation.
- [x] #5 Automated rendering tests cover actor yaw, mesh presence categories, and camera framing contracts where practical.
- [x] #6 Lint, typecheck, tests, and docs pass before completion.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace the minimal Three.js renderer shell with a real scene graph: floor, lighting, camera projection, pooled entity groups, and cleanup.
2. Build simulation-derived mesh groups for players, enemies, props, pickups, projectiles, UI markers, and transient effects using original low-poly/blocky geometry.
3. Map simulation X/Y to Three.js X/Z and convert simulation facing angles to vertical-axis yaw, so actors rotate like 3D characters instead of tilted sprites.
4. Keep render state derived from buildGameRenderFrame snapshots/events and avoid mutating simulation state.
5. Add pure renderer helper exports and tests for yaw, camera projection, and scene object classification; run targeted and full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the actual Three.js scene presentation: pooled scene entities, orthographic camera plan, concrete floor/grid, lights/shadows, mesh actor groups with vertical-axis yaw, crate/barrel/wall/debris/pickup/projectile/effect/marker geometry, material tint/opacity syncing, and cleanup. Renderer consumes buildGameRenderFrame snapshots/effects and does not mutate simulation state. Added tests for simulation angle to Three yaw, scene object signatures, and camera plan. Validation passed: bun test tests/game-rendering.test.ts; bun run typecheck; bun run lint; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Built the real Three.js game scene presentation. The renderer now maintains a pooled Three.js scene graph with a concrete floor/grid, orthographic camera projection, lighting and shadows, and mesh groups for players, enemies, crates, barrels, walls, debris, pickups, projectiles, UI markers, and transient effects. Player and enemy facing uses simulationAngleToThreeYaw so actors turn around the vertical axis from authoritative simulation direction instead of rotating flat sprites.

Renderer state remains derived from buildGameRenderFrame snapshots and transient render effects. It does not mutate simulation state or change gameplay authority. Tests now cover Three.js yaw conversion, scene object signatures, and camera projection planning.

Validation passed: bun test tests/game-rendering.test.ts; bun run typecheck; bun run lint; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
