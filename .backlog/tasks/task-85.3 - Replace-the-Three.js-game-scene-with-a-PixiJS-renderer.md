---
id: TASK-85.3
title: Replace the Three.js game scene with a PixiJS renderer
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 19:52'
labels:
  - rendering
  - gameplay
  - architecture
  - tests
milestone: m-1
dependencies:
  - TASK-85.1
  - TASK-85.2
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/setup.md
modified_files:
  - package.json
  - bun.lock
  - app/game/rendering
  - app/components/game/runtime
  - app/game/assets/manifest.ts
  - tests/game-rendering.test.ts
  - tests/game-runtime.test.ts
  - tests/bootstrap.test.ts
  - docs/stack.md
  - docs/visual-language.md
parent_task_id: TASK-85
priority: high
ordinal: 1300
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the canonical PixiJS v8 game scene renderer for the playable game route and remove the Three.js gameplay renderer path. The renderer must consume Rust/WASM authority snapshots and gameplay events through the existing runtime boundary, own only presentation state, and keep Vue/Tailwind responsible for shell/HUD UI outside the canvas. The renderer should load the generated 2D sprite assets, pool display objects, sync camera/interpolation/layers from render-frame data, and clean up canvas/GPU resources on unmount. Do not leave Three.js adapters, dual renderer switches, compatibility fallbacks, or stale 3D mesh code in the runtime path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 package.json and bun.lock use PixiJS v8 for the game scene renderer and remove Three.js when no active runtime code imports it.
- [ ] #2 The canonical rendering module exports a PixiJS-backed createGameSceneRenderer surface used by local and online game runtime shells without exposing Pixi-specific names to callers unnecessarily.
- [ ] #3 The Three.js renderer implementation, 3D material helpers, GLB/model-related runtime paths, and 3D-only tests are removed or replaced directly rather than kept as fallbacks.
- [ ] #4 The PixiJS renderer loads the generated asset manifest, maps render entities to sprites/containers, handles resize/camera/interpolation/layers, and destroys display objects/textures/canvas resources correctly.
- [ ] #5 Rendering remains snapshot/event driven and does not write gameplay decisions back into the Rust/WASM authority, multiplayer protocol, or Vue state.
- [ ] #6 Focused automated tests cover renderer export shape, render-frame mapping, asset alias mapping, mount/destroy behavior, cleanup behavior, and no remaining active Three.js runtime imports.
- [ ] #7 This task verifies its own runtime output in browser on the playable game route: the PixiJS canvas is nonblank, generated sprites render, starting a run still works, and console/runtime checks show no renderer-breaking errors.
- [ ] #8 Validation includes targeted rendering/runtime tests, lint, typecheck, full unit tests, local Worker route browser smoke evidence, and git diff whitespace checks, with any limitation recorded in the task notes.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read TASK-85.1 and TASK-85.2 outputs, current runtime shells, rendering modules, asset manifest, and rendering/runtime tests.
2. Replace Three.js dependencies and runtime imports with PixiJS v8 while keeping the external createGameSceneRenderer contract stable for callers where practical.
3. Implement the PixiJS renderer path: async app init, asset loading, layer containers, camera transform, entity sprite sync, interpolation/effects, resize, and destroy cleanup.
4. Remove stale Three.js renderer/material/model code and 3D-only tests directly; do not keep dual renderer fallbacks.
5. Add focused tests for exports, mapping, mount/destroy, cleanup, and no active Three.js imports.
6. Verify this task's own playable-route output in browser with screenshot/equivalent evidence and console/runtime checks, then run targeted and full validation.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
