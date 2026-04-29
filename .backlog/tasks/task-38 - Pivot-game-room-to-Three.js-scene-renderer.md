---
id: TASK-38
title: Pivot game room to Three.js scene renderer
status: To Do
assignee: []
created_date: '2026-04-29 17:32'
updated_date: '2026-04-29 17:32'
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
Parent initiative for replacing the PixiJS game scene with a Three.js orthographic 3D scene that preserves the existing host-owned 2D Rapier simulation and Vue HUD. The goal is a Boxhead-inspired presentation where characters, zombies, weapons, crates, barrels, and walls rotate around a vertical axis and read as simple 3D forms rather than flat rotated sprites.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The canonical stack and visual docs describe Three.js as the game scene renderer, with Vue owning HUD/UI and Rapier 2D remaining authoritative gameplay physics.
- [ ] #2 The playable /game route renders the arena with Three.js orthographic camera, real mesh rotation for actors/props, lighting, shadows, and readable Boxhead-like composition.
- [ ] #3 PixiJS is removed from the gameplay renderer path instead of kept as a compatibility fallback.
- [ ] #4 Automated tests, linting, typechecking, documentation updates, and browser visual verification are completed in the child tasks before this parent is marked Done.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Create and complete three child tasks in sequence:
1. TASK-38.1 makes Three.js the canonical renderer in docs/dependencies/runtime exports and removes PixiJS from the gameplay renderer contract.
2. TASK-38.2 builds the actual Three.js orthographic arena with mesh actors, props, lighting, shadows, effects, and simulation-driven yaw.
3. TASK-38.3 runs the local Worker dev app and verifies the live browser canvas before the parent is finalized.

Parent completion waits for all child tasks and validation results.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
