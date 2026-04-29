---
id: TASK-39
title: Tune Boxhead-style camera and player health bars
status: Done
assignee:
  - Codex
created_date: '2026-04-29 20:33'
updated_date: '2026-04-29 20:41'
labels:
  - gameplay
  - rendering
  - threejs
dependencies: []
modified_files:
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Adjust the Three.js game presentation to better match the Boxhead reference angle and show each player health bar above the character in-world. The renderer must keep actors upright and rotating around the vertical axis while making object height and screen direction read clearly.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Three.js game camera uses a Boxhead-like oblique angle with screen-aligned arena depth rather than the current diagonal-isometric feeling.
- [x] #2 Player health is displayed above each active player character as a compact in-world bar driven by authoritative simulation health.
- [x] #3 Health bars remain readable as the camera follows or zooms and do not replace the corner HUD.
- [x] #4 Renderer tests cover the camera plan and player health render mapping.
- [x] #5 Canonical docs are updated only if the current visual-language description changes.
- [x] #6 Browser verification confirms the game scene is nonblank and visually improved at http://127.0.0.1:8787/game.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by the user's direct request:
1. Tune the Three.js camera plan in `app/game/rendering/three-renderer.ts` from diagonal oblique to a Boxhead-like screen-aligned oblique camera, keeping actors upright and rotating around the vertical axis.
2. Add player health-bar render entities in `app/game/rendering/render-frame.ts` driven by `player.health / player.maxHealth` and positioned above each active player.
3. Render those health entities in Three.js as compact readable bars above the character without replacing the corner HUD.
4. Add targeted renderer tests for camera orientation and player health-bar mapping.
5. Update `docs/visual-language.md` only for current canonical visual/readability rules.
6. Run targeted tests, full lint/typecheck/test validation, and browser verification at `/game` before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented camera and health-bar presentation in the canonical render path. `resolveThreeCameraPlan` now uses a screen-aligned oblique camera offset, player snapshots emit `ui:health:<player>` render entities with `progress` derived from `health / maxHealth`, and the Three.js renderer displays those entities as compact in-world bars above live players. Browser QA used headless Chrome with SwiftShader at `http://127.0.0.1:8787/game`; the scene reached FIGHTING / WAVE 1 with one canvas and screenshot `tmp/task-39-boxhead-camera-health.png`. The only browser warnings were Chrome/SwiftShader ReadPixels GPU-stall messages from screenshot capture.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Tuned the Three.js camera to a screen-aligned oblique angle so the arena reads closer to the Boxhead reference while actors remain upright and rotate around the vertical axis.
- Added simulation-driven in-world player health bars above live players without removing or replacing the corner HUD.
- Updated visual-language documentation to make the screen-aligned camera and in-world health bars canonical.

Validation:
- `bun test tests/game-rendering.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `git diff --check`
- Browser QA at `http://127.0.0.1:8787/game`, screenshot saved to `tmp/task-39-boxhead-camera-health.png`; no application runtime errors observed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
