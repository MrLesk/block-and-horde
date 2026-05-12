---
id: TASK-85.4
title: Scale the PixiJS renderer for dense hordes and large rooms
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 20:52'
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
- [ ] #1 Renderer code defines explicit presentation budgets or quality tiers for hundreds of players, thousands of zombies, projectiles, pickups, breakables, and transient effects without changing gameplay state.
- [ ] #2 PixiJS display objects are pooled or reused for high-churn entities, and stale entities are removed without leaking display objects, textures, or event listeners.
- [ ] #3 Culling and level-of-detail behavior is renderer-owned, deterministic from camera/entity data, and does not hide gameplay information the player needs to act on.
- [ ] #4 High-volume repeated visuals use PixiJS-friendly batching or ParticleContainer/Particle where appropriate, with dynamic properties declared only where needed.
- [ ] #5 Dense-scene presentation prioritizes overhead player-info readability for hundreds of online players and up to 16 local players without moving per-player state into large global panels.
- [ ] #6 Dense-scene label prioritization keeps P1-P16 same-computer fighter markers distinct from remote online player names under crowding.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read the PixiJS renderer from TASK-85.3 and current render-frame/entity types.
2. Define renderer-owned budgets/quality tiers for players, zombies, projectiles, props, and effects under dense-room conditions.
3. Add pooling, batching-friendly grouping, app-level culling, stale cleanup, and ParticleContainer/Particle usage where repeated lightweight visuals need it.
4. Add large synthetic snapshot/render-frame tests for ordering, culling, pooling, stale cleanup, and stable behavior with hundreds of players and thousands of zombies.
5. Verify dense-scene behavior in a local browser or headless canvas performance smoke, then complete the project and task-specific DoD.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. Dense-scene behavior is governed by this task's acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md; generated image text must not override written requirements.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
- [ ] #6 Automated stress tests cover large render-frame inputs, culling boundaries, layer ordering, object pool reuse, stale entity cleanup, and stable frame output for large player/zombie counts.
- [ ] #7 Dense-scene output is verified with a local browser or headless canvas performance smoke, including approximate frame/render behavior and screenshot or equivalent evidence.
- [ ] #8 Whitespace/diff check passes or limitation documented.
- [ ] #9 Dense-scene verification includes screenshot or equivalent evidence for overhead-label prioritization under high player counts.
- [ ] #10 Dense-scene verification includes mixed local P1-P16 same-computer fighters, remote online players, and zombie density in the same frame or equivalent synthetic render evidence.
<!-- DOD:END -->
