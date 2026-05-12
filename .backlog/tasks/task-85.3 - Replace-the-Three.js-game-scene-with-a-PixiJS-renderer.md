---
id: TASK-85.3
title: Replace the Three.js game scene with a PixiJS renderer
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 23:13'
labels:
  - rendering
  - gameplay
  - architecture
  - tests
milestone: m-1
dependencies:
  - TASK-85.1
  - TASK-85.2
references:
  - docs/design/pixi-2d-pivot/mockups/mockup-arena-hud.png
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/setup.md
  - docs/design/pixi-2d-pivot/README.md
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
- [x] #1 package.json and bun.lock use PixiJS v8 for the game scene renderer and remove Three.js when no active runtime code imports it.
- [x] #2 The canonical rendering module exports a PixiJS-backed createGameSceneRenderer surface used by local and online game runtime shells without exposing Pixi-specific names to callers unnecessarily.
- [x] #3 The Three.js renderer implementation, 3D material helpers, GLB/model-related runtime paths, and 3D-only tests are removed or replaced directly rather than kept as fallbacks.
- [x] #4 The PixiJS renderer loads the generated asset manifest, maps render entities to sprites/containers, handles resize/camera/interpolation/layers, and destroys display objects/textures/canvas resources correctly.
- [x] #5 Rendering remains snapshot/event driven and does not write gameplay decisions back into the Rust/WASM authority, multiplayer protocol, or Vue state.
- [x] #6 The PixiJS renderer presents player names, health, ammo/status, and local-player markers as compact overhead elements anchored to player sprites, while the global HUD remains minimal.
- [x] #7 Active-play weapon UI uses a compact focused-player current-weapon treatment instead of a persistent multi-slot weapon strip.
- [x] #8 Overhead local-player markers distinguish P1-P16 same-computer fighters from named remote online players in active play.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace Three.js renderer dependencies with PixiJS v8: remove active Three.js runtime dependencies/imports when no runtime code uses them, add `pixi.js`, refresh `bun.lock`, and update bootstrap/package tests to assert PixiJS and no active Three.js renderer dependency.
2. Keep the caller-facing `createGameSceneRenderer(container, options)` surface stable where practical, but replace the implementation with a PixiJS-backed renderer module exported from `app/game/rendering/index.ts` without exposing Pixi-specific names to runtime shell callers unnecessarily.
3. Delete the active Three.js renderer/material/model implementation files and replace 3D-only tests directly; do not leave dual renderer switches, compatibility fallbacks, 3D helpers, or runtime shims.
4. Implement the PixiJS renderer with `Application` async init, generated manifest/bundle loading, stable ground/world/effects/ui containers, camera transforms from `GameRenderCamera`, entity/effect sprite sync from `GameRenderFrame`, stale display cleanup, resize handling, and app/canvas/resource destruction on unmount.
5. Map render entities to generated TASK-85.2 assets for players, enemies including runner, props, pickups, projectiles, effects, shadows, and markers. Keep only sane basic reuse in this task; explicit dense-scale budgets, stress pooling, culling, and ParticleContainer work remain TASK-85.4.
6. Render overhead player information anchored to player sprites: local same-computer fighters show compact P1-P16 markers, remote online players show compact names/labels, and nearby/focused players show health, ammo/status, and focused current-weapon treatment. Do not add a persistent multi-slot weapon strip or large active-play roster.
7. Extend renderer options only for presentation metadata needed for labels/current local ids. Local, online host, and online guest shells may pass derived label/current-player metadata, but the renderer must not write gameplay decisions back to simulation, multiplayer protocol, or Vue gameplay state.
8. Replace Three.js pointer unprojection with direct 2D camera math so pointer movement/aim continues through the existing runtime input boundary.
9. Update focused tests for renderer export shape, no active Three imports, render-frame to asset alias mapping, P1-P16/local-vs-remote overhead metadata, current weapon treatment, pointer camera math, asset bundle loading contract, mount/destroy cleanup via practical mocks, and runtime shell integration.
10. Update only TASK-85.3-required docs such as setup/visual/renderer docs where implementation details changed. Do not make TASK-85.4 scale claims or implement TASK-87 UI.
11. Run browser/playable-route smoke after implementation and save persistent evidence under `docs/design/pixi-2d-pivot/evidence/task-85.3/`: nonblank PixiJS canvas, generated sprites, active run starts, minimal global HUD, overhead player info, current weapon treatment, and required mixed local/online evidence with multiple P-seat local markers plus remote online names. If normal room flow cannot provide the mixed scene deterministically, create a renderer-owned test/dev smoke fixture or equivalent evidence path that is not normal player-facing product UI and does not implement TASK-87/TASK-85.4 behavior.
12. Validate with lint, typecheck, targeted rendering/runtime/bootstrap/assets tests, full tests if feasible, `git diff --check`, and focused searches for active Three.js runtime imports before finalizing TASK-85.3 through Backlog.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. The renderer contract is defined by this task's acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md; generated image text must not override written requirements.

Supervisor approved Laplace's TASK-85.3 plan with one correction: AC #10 mixed local/online browser evidence is required, not optional. If normal room flow cannot produce it deterministically, implementation must include a renderer-owned test/dev smoke fixture or equivalent evidence path that is not normal player-facing UI and does not implement TASK-87/TASK-85.4. Implementation is now authorized for TASK-85.3.

Supervisor approved the recorded implementation plan with one correction: AC #10 mixed local/online browser evidence is required. If normal room flow cannot produce it deterministically, create a renderer-owned test/dev smoke fixture or equivalent evidence path that is not normal player-facing product UI and does not implement TASK-87 or TASK-85.4. Beginning implementation under TASK-85.3 scope; no commit or push.

Laplace started implementation after plan approval, changed package metadata and render-frame/type files, then missed a direct final status poll. Supervisor stopped the worker while preserving the worktree. The current partial TASK-85.3 state removes Three.js dependencies and adds PixiJS but has not yet replaced active Three.js renderer code, which temporarily blocks global typecheck. Replacement worker must inspect current diff, continue under the approved plan, and fix the incomplete dependency/code transition before final validation.

Replacement worker Archimedes inspected TASK-85.3, the approved plan, current partial diff, renderer/runtime/tests/package state, canonical docs, and installed pixi.js v8.18.1 types. Archimedes confirmed the approved plan still fits with no amendment. Supervisor approves implementation to finish the transition, including active Three.js renderer removal, PixiJS renderer implementation, partial render-frame cleanup, tests, persistent evidence, and Backlog finalization while avoiding TASK-87 files.

Replacement worker Archimedes made the main renderer transition changes, including deleting Three.js renderer files and adding a PixiJS renderer file, but missed a direct status poll and no validation process was running. Supervisor stopped the worker while preserving worktree changes. A finisher worker must inspect the current implementation, run validation, correct gaps, produce persistent browser evidence, and finalize TASK-85.3 through Backlog if complete.

Finisher worker Poincare inspected the partial TASK-85.3 implementation, current diff, pixi-renderer.ts, runtime shell metadata changes, package state, tests, docs, asset manifest, active Three search, and installed pixi.js v8.18.1 types. Poincare confirmed the approved plan still fits with no amendment. Supervisor approves narrow fixes, validation, persistent browser evidence, and Backlog finalization under the recorded plan.

Finisher worker completed TASK-85.3 validation and narrow fixes. Fixed the Pixi renderer to avoid direct `window.devicePixelRatio` access in Node/test contexts and added visible Pixi `Graphics` progress fills for `GameRenderEntity.progress` on health/ammo markers. Strengthened `tests/game-rendering.test.ts` coverage for progress marker rendering, event/snapshot render effects, and mutation safety. Browser evidence was produced via local Google Chrome CDP fallback because the in-app browser backend was unavailable; screenshots and report are under `docs/design/pixi-2d-pivot/evidence/task-85.3/`. Validation passed: `bun run lint`, `bun run typecheck`, `bun run test`, `git diff --check`, and active runtime Three import search over app/server/package/config paths. No commit or push per supervisor instruction.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the TASK-85.3 PixiJS renderer transition and verification pass.

Summary:
- Replaced the active game renderer path with PixiJS-backed `createGameSceneRenderer` exports and no active Three.js runtime imports.
- Added renderer support for visible health/ammo progress fills from `GameRenderEntity.progress`.
- Preserved runtime-shell metadata passing for local player ids, focused player id, and player labels across local, online host, and online guest shells.
- Strengthened renderer tests for Pixi mount/destroy, stale cleanup, progress marker rendering, render-frame asset mapping, focused current-weapon treatment, event/snapshot render effects, mutation safety, pointer/camera math, and active Three.js removal.
- Saved browser evidence under `docs/design/pixi-2d-pivot/evidence/task-85.3/`, including playable-route active Pixi run evidence and a renderer-owned mixed local/online fixture showing P-seat local markers plus a remote online name.

Validation:
- `bun run lint` passed.
- `bun run typecheck` passed.
- `bun run test` passed: Rust game-core tests and Vitest suite.
- `git diff --check` passed.
- Active runtime Three import search returned no matches in app/server/package/config paths.
- Browser smoke via local Chrome CDP fallback passed with nonblank canvas screenshots, generated sprite alias evidence, no renderer-breaking console/network errors, active run evidence, and mixed local/online overhead treatment evidence.

No commit or push was performed per supervisor instruction.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
- [x] #6 Focused automated tests cover renderer export shape, render-frame mapping, asset alias mapping, mount/destroy behavior, cleanup behavior, and no remaining active Three.js runtime imports.
- [x] #7 Playable-route browser smoke confirms the PixiJS canvas is nonblank, generated sprites render, starting a run still works, and console/runtime checks show no renderer-breaking errors.
- [x] #8 Whitespace/diff check passes or limitation documented.
- [x] #9 Playable-route browser smoke records screenshot evidence that active play uses minimal global HUD chrome and overhead player information.
- [x] #10 Playable-route browser smoke includes a mixed local/online fixture showing multiple same-computer P-seat markers and remote online player names as distinct overhead treatments.
<!-- DOD:END -->
