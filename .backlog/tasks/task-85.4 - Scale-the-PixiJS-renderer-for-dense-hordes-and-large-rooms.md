---
id: TASK-85.4
title: Scale the PixiJS renderer for dense hordes and large rooms
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 23:41'
labels:
  - rendering
  - performance
  - gameplay
  - tests
milestone: m-1
dependencies:
  - TASK-85.3
references:
  - docs/design/pixi-2d-pivot/mockups/mockup-arena-hud.png
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - app/game/rendering
  - tests/game-rendering.test.ts
  - tests/game-runtime.test.ts
  - docs/stack.md
  - docs/visual-language.md
parent_task_id: TASK-85
priority: high
ordinal: 1400
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add the renderer-side scale path for the new PixiJS 2D scene so the presentation remains stable when a room contains hundreds of active players and thousands of zombies. This task is about rendering and presentation pressure only; do not change gameplay authority, Rust/WASM simulation rules, WebRTC protocol authority, or Cloudflare responsibilities. Use PixiJS batching, spritesheets, object pools, app-level culling, layer ordering, and ParticleContainer/Particle where lightweight repeated visuals need higher throughput. Define practical quality tiers for nearby actors, distant actors, effects, and offscreen entities so the scene remains readable instead of trying to render every detail at all times.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Renderer code defines explicit presentation budgets or quality tiers for hundreds of players, thousands of zombies, projectiles, pickups, breakables, and transient effects without changing gameplay state.
- [x] #2 PixiJS display objects are pooled or reused for high-churn entities, and stale entities are removed without leaking display objects, textures, or event listeners.
- [x] #3 Culling and level-of-detail behavior is renderer-owned, deterministic from camera/entity data, and does not hide gameplay information the player needs to act on.
- [x] #4 High-volume repeated visuals use PixiJS-friendly batching or ParticleContainer/Particle where appropriate, with dynamic properties declared only where needed.
- [x] #5 Dense-scene presentation prioritizes overhead player-info readability for hundreds of online players and up to 16 local players without moving per-player state into large global panels.
- [x] #6 Dense-scene label prioritization keeps P1-P16 same-computer fighter markers distinct from remote online player names under crowding.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add renderer-owned presentation budget and LOD helpers around `app/game/rendering/pixi-renderer.ts` for camera-distance culling, entity quality tiers, label priority, and per-kind budgets.
2. Replace destroy-on-stale behavior for high-churn renderer entries with display-object reuse pools keyed by render signature/layer, while preserving final cleanup on renderer destroy.
3. Keep gameplay-critical visible actors as full sprites, but apply deterministic renderer-owned viewport-margin culling and simplified presentation for dense distant entities without changing `GameRenderFrame` or simulation state.
4. Keep stable layer ordering and batching-friendly grouping; use PixiJS `ParticleContainer`/`Particle` only where the current entity shape can be represented without losing required per-object detail.
5. Rework overhead label synchronization so focused players and same-computer P1-P16 labels win first, remote online names degrade under crowding, and labels stay above sprites rather than moving to global panels.
6. Extend renderer tests and Pixi mocks as needed for pooled reuse, culling/LOD boundaries, layer ordering, stale cleanup, dense label priority, and stable frame output with hundreds of players and thousands of zombies.
7. Add dense-scene browser/headless or equivalent synthetic render evidence under `docs/design/pixi-2d-pivot/evidence/task-85.4/`, including mixed P1-P16 same-computer markers, remote online names, and zombie density in the same scene.
8. Update relevant canonical docs for renderer-side scale behavior.
9. Run required validation: focused renderer/runtime tests, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. Dense-scene behavior is governed by this task's acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md; generated image text must not override written requirements.

Implemented renderer-side dense-scene scaling in the PixiJS renderer: explicit presentation budgets, deterministic culling from camera/entity data, pooled display-object reuse for entities and overhead labels, lightweight enemy particle overflow, and dense overhead-label prioritization for P1-P16 local markers before remote online names.

Added automated renderer stress coverage for hundreds of players and thousands of zombies, culling boundaries, layer ordering, pooled stale entity reuse, particle overflow budgets, and stable repeated dense-frame output. Added required synthetic dense-scene evidence under docs/design/pixi-2d-pivot/evidence/task-85.4/.

Validation passed: bun run lint; bun run typecheck; bunx vitest run tests/game-rendering.test.ts tests/game-runtime.test.ts; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added renderer-owned presentation budgets and deterministic culling/LOD selection for dense PixiJS scenes without changing simulation or protocol state.
- Reused Pixi display objects through renderer-owned pools, added lightweight ParticleContainer overflow for dense zombie presentation, and preserved stable layer ordering.
- Prioritized overhead labels so focused/local P1-P16 same-computer fighters stay distinct from remote online names under crowding.
- Updated stack/visual/design docs and added TASK-85.4 dense synthetic evidence showing mixed local markers, remote names, and zombie density in one frame.

Validation:
- bun run lint
- bun run typecheck
- bunx vitest run tests/game-rendering.test.ts tests/game-runtime.test.ts
- bun run test
- git diff --check

Notes:
- Evidence lives in docs/design/pixi-2d-pivot/evidence/task-85.4/.
- No commit or push was performed per supervisor instruction.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
- [x] #6 Automated stress tests cover large render-frame inputs, culling boundaries, layer ordering, object pool reuse, stale entity cleanup, and stable frame output for large player/zombie counts.
- [x] #7 Dense-scene output is verified with a local browser or headless canvas performance smoke, including approximate frame/render behavior and screenshot or equivalent evidence.
- [x] #8 Whitespace/diff check passes or limitation documented.
- [x] #9 Dense-scene verification includes screenshot or equivalent evidence for overhead-label prioritization under high player counts.
- [x] #10 Dense-scene verification includes mixed local P1-P16 same-computer fighters, remote online players, and zombie density in the same frame or equivalent synthetic render evidence.
<!-- DOD:END -->
