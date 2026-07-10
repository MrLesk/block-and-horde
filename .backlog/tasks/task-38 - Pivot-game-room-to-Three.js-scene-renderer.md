---
id: TASK-38
title: Pivot game room to Three.js scene renderer
status: Done
assignee:
  - Codex
created_date: '2026-04-29 17:32'
updated_date: '2026-04-29 17:52'
labels:
  - architecture
  - rendering
  - gameplay
  - docs
dependencies: []
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/gameplay.md
modified_files:
  - docs/stack.md
  - docs/visual-language.md
  - package.json
  - app/game/rendering
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Parent initiative for replacing the PixiJS game scene with a Three.js orthographic 3D scene that preserves the existing host-owned 2D Rapier simulation and Vue HUD. The goal is a blocky cooperative-survival presentation where characters, zombies, weapons, crates, barrels, and walls rotate around a vertical axis and read as simple 3D forms rather than flat rotated sprites.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The canonical stack and visual docs describe Three.js as the game scene renderer, with Vue owning HUD/UI and Rapier 2D remaining authoritative gameplay physics.
- [x] #2 The playable /game route renders the arena with Three.js orthographic camera, real mesh rotation for actors/props, lighting, shadows, and readable screen-aligned composition.
- [x] #3 PixiJS is removed from the gameplay renderer path instead of kept as a compatibility fallback.
- [x] #4 Automated tests, linting, typechecking, documentation updates, and browser visual verification are completed in the child tasks before this parent is marked Done.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Create and complete three child tasks in sequence:
1. TASK-38.1 makes Three.js the canonical renderer in docs/dependencies/runtime exports and removes PixiJS from the gameplay renderer contract.
2. TASK-38.2 builds the actual Three.js orthographic arena with mesh actors, props, lighting, shadows, effects, and simulation-driven yaw.
3. TASK-38.3 runs the local Worker dev app and verifies the live browser canvas before the parent is finalized.

Parent completion waits for all child tasks and validation results.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completed child tasks TASK-38.1, TASK-38.2, and TASK-38.3. The stack now uses Three.js for the game scene, PixiJS is removed from dependencies/runtime renderer path, /game renders a Three.js mesh scene with 3D actor yaw, and browser verification captured a started run with no renderer-breaking console/runtime errors. Full validation passed after browser QA: bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the Three.js scene renderer pivot across all child tasks.

TASK-38.1 made Three.js canonical: package.json/bun.lock now use three and @types/three, pixi.js is removed, docs describe Three.js orthographic 3D presentation over host-owned 2D Rapier simulation, and GameRuntimeShell mounts createGameSceneRenderer from the canonical rendering module.

TASK-38.2 implemented the scene: a pooled Three.js renderer with floor/grid, lighting, shadows, mesh players/enemies/props/pickups/projectiles/effects, and simulation-driven vertical-axis yaw so actors rotate as 3D forms instead of flat sprites.

TASK-38.3 verified the live browser output: bun run dev served /game at http://127.0.0.1:8787, browser QA loaded one canvas, clicked Start run, reached FIGHTING with 6 threats, captured tmp/task-38-three-game-started.png, and found no Runtime.exceptionThrown or console error/assert events.

Validation passed: bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
