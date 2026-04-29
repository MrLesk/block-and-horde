---
id: TASK-38.1
title: Make Three.js the canonical game renderer
status: To Do
assignee: []
created_date: '2026-04-29 17:32'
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
  - app/game/rendering/index.ts
  - app/game/rendering/types.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests
parent_task_id: TASK-38
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the canonical game rendering stack from PixiJS to Three.js for the game scene. Update docs, dependencies, renderer exports, and the runtime shell so /game mounts a Three.js renderer directly. This task is about the renderer boundary and canonical stack; it must not preserve PixiJS as a runtime fallback.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/stack.md and docs/visual-language.md identify Three.js as the game scene renderer and describe orthographic 3D presentation over 2D Rapier simulation.
- [ ] #2 package.json and lockfile include Three.js and remove PixiJS when no runtime code imports it.
- [ ] #3 GameRuntimeShell mounts a Three.js renderer through the canonical rendering module path.
- [ ] #4 Pixi-specific renderer types/exports are removed or renamed so the codebase does not expose Pixi as the gameplay renderer contract.
- [ ] #5 Relevant tests are updated for the new renderer naming and stack contract.
- [ ] #6 Lint, typecheck, and tests pass before completion.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
