---
id: TASK-38.1
title: Make Three.js the canonical game renderer
status: Done
assignee:
  - Codex
created_date: '2026-04-29 17:32'
updated_date: '2026-04-29 17:39'
labels:
  - architecture
  - rendering
  - docs
dependencies: []
documentation:
  - docs/stack.md
  - docs/visual-language.md
modified_files:
  - package.json
  - bun.lock
  - docs/stack.md
  - docs/visual-language.md
  - docs/setup.md
  - docs/simulation.md
  - docs/protocol.md
  - app/game/rendering/index.ts
  - app/game/rendering/types.ts
  - app/game/rendering/three-renderer.ts
  - app/game/rendering/pixi-renderer.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests/bootstrap.test.ts
  - tests/game-runtime.test.ts
  - tests/game-assets.test.ts
parent_task_id: TASK-38
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the canonical game rendering stack from PixiJS to Three.js for the game scene. Update docs, dependencies, renderer exports, and the runtime shell so /game mounts a Three.js renderer directly. This task is about the renderer boundary and canonical stack; it must not preserve PixiJS as a runtime fallback.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docs/stack.md and docs/visual-language.md identify Three.js as the game scene renderer and describe orthographic 3D presentation over 2D Rapier simulation.
- [x] #2 package.json and lockfile include Three.js and remove PixiJS when no runtime code imports it.
- [x] #3 GameRuntimeShell mounts a Three.js renderer through the canonical rendering module path.
- [x] #4 Pixi-specific renderer types/exports are removed or renamed so the codebase does not expose Pixi as the gameplay renderer contract.
- [x] #5 Relevant tests are updated for the new renderer naming and stack contract.
- [x] #6 Lint, typecheck, and tests pass before completion.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Install Three.js with Bun and remove PixiJS once no code imports it.
2. Update docs/stack.md and docs/visual-language.md to make Three.js the canonical scene renderer and remove Pixi-specific renderer language.
3. Rename renderer-facing options/types from Pixi-specific names to canonical game renderer names.
4. Add the Three.js renderer module path and update GameRuntimeShell to import it.
5. Run targeted searches/tests plus lint/typecheck/test before finalizing this task.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Switched the canonical renderer boundary from PixiJS to Three.js: dependencies now include three and @types/three, pixi.js is removed, the runtime shell dynamically imports ~/game/rendering and mounts createGameSceneRenderer, and Pixi-specific renderer type names were replaced with canonical scene renderer names. Added a minimal Three.js renderer shell that will be expanded by TASK-38.2. Validation passed: bun test tests/bootstrap.test.ts tests/game-runtime.test.ts; bun run typecheck; bun run lint; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Made Three.js the canonical game scene renderer boundary. package.json/bun.lock now use three and @types/three, pixi.js is removed, GameRuntimeShell mounts createGameSceneRenderer from ~/game/rendering, and renderer option types no longer expose Pixi-specific names. Canonical docs now describe Three.js orthographic 3D presentation over host-owned 2D Rapier simulation, and Pixi-specific doc language was removed from stack/simulation/protocol/setup/visual docs.

Added a minimal Three.js renderer shell so the runtime compiles on the new renderer path; TASK-38.2 expands this into the full Boxhead-style arena presentation.

Validation passed: bun test tests/bootstrap.test.ts tests/game-runtime.test.ts; bun run typecheck; bun run lint; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
