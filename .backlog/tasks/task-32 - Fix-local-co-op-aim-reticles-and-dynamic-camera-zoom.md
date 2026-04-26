---
id: TASK-32
title: Fix local co-op aim reticles and dynamic camera zoom
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:28'
updated_date: '2026-04-26 10:34'
labels:
  - gameplay
  - rendering
  - bug
dependencies: []
references:
  - app/game/rendering/render-frame.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests/game-rendering.test.ts
documentation:
  - docs/visual-language.md
  - docs/gameplay.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/rendering/pixi-renderer.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/types.ts
  - docs/gameplay.md
  - docs/visual-language.md
  - tests/game-rendering.test.ts
  - tests/game-runtime.test.ts
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the local /game presentation so same-device co-op does not show duplicated crosshairs for one player and the shared camera changes zoom as active local players move close together or far apart. Keep rendering derived from simulation snapshots and camera options, with no gameplay authority moved into the renderer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Each active local player has a clear aim presentation without a duplicated generic reticle plus weapon reticle on the same player.
- [x] #2 The local co-op camera zooms in when active players are close together and zooms out when they separate, while still respecting arena bounds and viewport size.
- [x] #3 Single-player local mode keeps readable camera framing without relying on a second inactive player.
- [x] #4 Rendering tests cover reticle de-duplication and distance-based co-op camera zoom behavior, with docs updated for the canonical camera behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect render-frame camera and aim marker generation to confirm where generic reticles and weapon cues overlap.
2. Add canonical render-frame inputs for local player ids/camera subjects so /game can mark both active same-device players as local without relying on inactive seats.
3. Update aim marker generation so a local player's weapon presentation replaces the generic reticle instead of stacking a second primary crosshair.
4. Update camera resolution so co-op framing computes scale from active player bounds, zooming in when close and out when separated while clamping to arena fit/readability limits.
5. Update /game shell, docs, and focused render/runtime tests, then run lint, typecheck, full tests, and whitespace validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the render-frame fix for duplicated local aim markers by replacing single-local-player rendering with explicit local player id arrays and making the primary local reticle the only crosshair asset for each local player. Pistol no longer adds a second reticle; shotgun spread uses supplemental wave markers around the primary reticle.

Added camera subjects to render options so local /game can frame active snapshot players and compute camera scale from active player spread. The camera zooms to the readable max when local players are close or solo, zooms out as active players separate, and clamps subject-driven framing inside arena bounds.

Validation passed: bun test tests/game-rendering.test.ts tests/game-runtime.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check; curl -I --max-time 5 http://127.0.0.1:8787/game returned HTTP 200. In-app browser automation could not attach because no active Codex browser pane was available, and Chrome DevTools could not connect to a DevToolsActivePort.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed local co-op presentation bugs in the renderer and /game shell. The renderer now accepts multiple local player ids so both same-device players receive local aim presentation, and the primary reticle is the single crosshair asset per local player. Pistol no longer stacks an extra guide/endpoint reticle, while shotgun and grenade keep supplemental weapon cues that do not create a second primary crosshair.

Added camera subjects to render options and wired /game to pass active snapshot player positions. Local camera scale now derives from active player spread: solo and close co-op play zoom in for readability, separated players zoom out, and subject-driven framing is clamped to arena bounds. Updated gameplay and visual-language docs to describe the canonical reticle and camera behavior.

Validation passed: focused rendering/runtime tests, lint, typecheck, full test suite, whitespace check, and HTTP 200 smoke for /game. Visual browser automation was unavailable from the current Codex browser/DevTools bridge, so visual confirmation is limited to automated render behavior tests and local HTTP smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
