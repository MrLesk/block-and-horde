---
id: TASK-85
title: Pivot game room back to PixiJS 2D rendering
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:23'
updated_date: '2026-05-12 19:52'
labels:
  - architecture
  - rendering
  - gameplay
  - visual-design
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
  - docs/setup.md
  - AGENTS.md
  - package.json
  - bun.lock
  - app/game/rendering
  - app/components/game/runtime
  - assets/source/game
  - public/assets/game
  - tests
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Parent initiative for replacing the current Three.js game scene with a PixiJS v8 2D sprite renderer while preserving the Rust/WASM authority, 2D gameplay physics, Vue HUD, Nuxt shell, WebRTC room model, and Cloudflare-only signaling boundary. The result should be a polished browser-first 2D arena presentation that can support hundreds of active players and thousands of zombies through renderer-owned batching, pooling, culling, and level-of-detail rules. Do not keep Three.js as a gameplay renderer fallback. All new game sprites, visual mockups, sprite sheets, and asset source art created for this pivot must be generated with Codex image generation/imagegen and then reviewed through the task that creates or integrates them. Each implementation child task must verify its own work with focused automated tests and, when it changes user-visible/runtime output, browser evidence from the relevant route or preview; there is no separate final verification task to compensate for missing verification in earlier tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Canonical docs identify PixiJS v8 as the game scene renderer and remove Three.js as the supported gameplay renderer path.
- [ ] #2 New or replaced sprites, mockups, sprite sheets, and runtime visual assets for this pivot are generated with Codex image generation/imagegen and verified by the task that creates or integrates them.
- [ ] #3 The playable game route renders the arena through a PixiJS-backed renderer that consumes Rust/WASM authority snapshots and events without mutating gameplay state, and the renderer replacement task verifies that output in browser before completion.
- [ ] #4 The renderer has explicit scale targets and validation coverage for hundreds of players and thousands of zombies through batching, pooling, culling, and appropriate level-of-detail behavior, including its own dense-scene browser or headless performance smoke.
- [ ] #5 Each child task includes focused automated tests, required docs updates, and task-specific verification evidence before being marked Done.
- [ ] #6 The pivot removes active Three.js gameplay-renderer code instead of keeping dual renderer switches, compatibility fallbacks, or 3D runtime shims.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Complete TASK-85.1 to make the PixiJS v8 2D renderer decision canonical in docs and agent instructions.
2. Complete TASK-85.2 to generate and package the 2D visual direction and runtime sprite assets using Codex image generation/imagegen, including that task's own browser/contact-sheet verification.
3. Complete TASK-85.3 to replace the Three.js runtime renderer with a PixiJS-backed createGameSceneRenderer path, remove 3D fallback code, and verify the playable route in browser inside that task.
4. Complete TASK-85.4 to harden and verify the PixiJS renderer for dense rooms with pooling, batching, culling, level-of-detail behavior, automated stress tests, and that task's own dense-scene browser/headless smoke.
5. Finalize this parent only after all child implementation tasks have their own validation notes and evidence.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
