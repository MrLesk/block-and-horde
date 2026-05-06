---
id: TASK-49
title: Replace runtime zombie with Tripo rigged GLB candidate
status: Done
assignee:
  - Codex
created_date: '2026-05-01 12:39'
updated_date: '2026-05-01 13:10'
labels:
  - art
  - rendering
  - threejs
  - zombie
dependencies:
  - TASK-48
documentation:
  - docs/visual-language.md
  - >-
    .backlog/tasks/task-48 -
    Build-animated-Tripo-zombie-asset-pipeline-with-3D-AI-Studio.md
modified_files:
  - app/game/rendering/three-renderer.ts
  - assets/source/game/ATTRIBUTION.md
  - docs/visual-language.md
  - nuxt.config.ts
  - public/assets/game/v1/characters/enemy-zombie.glb
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Integrate the selected TASK-48 Tripo rigged zombie GLB into the Three.js game scene as the standard zombie actor so the current game camera and horde readability can be evaluated in-browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The selected TASK-48 rigged zombie GLB is available from the public game asset path.
- [x] #2 Standard zombie enemies render with the GLB model in the Three.js scene while brute/runner rendering remains unchanged.
- [x] #3 Model scale, orientation, grounding, shadows, and tint/material state are handled in the existing renderer contract.
- [x] #4 Docs record the current zombie runtime asset source without adding investigation notes to canonical docs.
- [x] #5 Targeted rendering tests, lint, typecheck, and unit tests pass or limitations are documented.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the standard runtime zombie with the selected Tripo rigged GLB candidate, normalized it into game scale, corrected source facing to match simulation yaw, cloned per-instance geometry/materials, and pre-bundled the Three.js GLTF/Skeleton utilities for local dev. Brute and runner enemies remain procedural. Updated visual-language and attribution docs, added asset coverage, and verified in Chrome at http://127.0.0.1:8787/game.

Follow-up correction: removed the GLB source yaw offset after browser inspection showed the Tripo model's native forward axis already matches the renderer actor convention. Revalidated targeted rendering/assets tests, typecheck, lint, full test suite, and Chrome gameplay view.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
