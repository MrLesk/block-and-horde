---
id: TASK-85
title: Pivot game room back to PixiJS 2D rendering
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:23'
updated_date: '2026-05-12 19:26'
labels:
  - architecture
  - rendering
  - gameplay
  - visual-design
  - mobile
  - docs
milestone: m-1
dependencies: []
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/gameplay.md
  - docs/setup.md
modified_files:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/gameplay.md
  - docs/setup.md
  - AGENTS.md
  - package.json
  - bun.lock
  - app/game/rendering
  - app/components/game/runtime
  - app/game/runtime
  - assets/source/game
  - public/assets/game
  - tests
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Parent initiative for replacing the current Three.js game scene with a PixiJS v8 2D sprite renderer while preserving the Rust/WASM authority, 2D gameplay physics, Vue HUD, Nuxt shell, WebRTC room model, and Cloudflare-only signaling boundary. The result should be a polished browser-first 2D arena presentation that can support hundreds of active players and thousands of zombies through renderer-owned batching, pooling, culling, and level-of-detail rules. Do not keep Three.js as a gameplay renderer fallback. All new game sprites, visual mockups, sprite sheets, and asset source art created for this pivot must be generated with Codex image generation/imagegen and then reviewed in the actual game camera before becoming committed runtime assets. Touchscreen controls must use nipplejs rather than a custom virtual joystick implementation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Canonical docs identify PixiJS v8 as the game scene renderer and remove Three.js as the supported gameplay renderer path.
- [ ] #2 The playable game route renders the arena through a PixiJS-backed renderer that consumes Rust/WASM authority snapshots and events without mutating gameplay state.
- [ ] #3 New or replaced sprites, mockups, sprite sheets, and runtime visual assets for this pivot are generated with Codex image generation/imagegen and verified in-game before commit.
- [ ] #4 The renderer has explicit scale targets and validation coverage for hundreds of players and thousands of zombies through batching, pooling, culling, and appropriate level-of-detail behavior.
- [ ] #5 Touchscreen play uses nipplejs for virtual movement/aim controls and maps into the same runtime input contract as keyboard, mouse, and gamepad controls.
- [ ] #6 Each child task includes focused automated tests, required docs updates, and local validation results before being marked Done.
- [ ] #7 Browser verification confirms a nonblank, readable 2D canvas scene with no renderer-breaking console/runtime errors before this parent is finalized.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Complete TASK-85.1 to make the PixiJS v8 2D renderer decision canonical in docs and agent instructions.
2. Complete TASK-85.2 to generate and package the 2D visual direction and runtime sprite assets using Codex image generation/imagegen.
3. Complete TASK-85.3 to replace the Three.js runtime renderer with a PixiJS-backed createGameSceneRenderer path and remove 3D fallback code.
4. Complete TASK-85.4 to harden the PixiJS renderer for dense rooms with pooling, batching, culling, and level-of-detail behavior.
5. Complete TASK-85.5 to add nipplejs touchscreen controls that feed the same runtime input contract as existing local controls.
6. Complete TASK-85.6 to verify the desktop, dense-scene, and touchscreen browser output before finalizing this parent task.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
