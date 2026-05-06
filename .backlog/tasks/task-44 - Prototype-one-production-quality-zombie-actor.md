---
id: TASK-44
title: Prototype one production-quality zombie actor
status: Done
assignee: []
created_date: '2026-04-30 16:02'
updated_date: '2026-04-30 16:12'
labels:
  - art
  - rendering
  - threejs
dependencies: []
documentation:
  - docs/visual-language.md
  - docs/stack.md
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create a focused visual spike for one Block & Horde zombie actor using controlled Three.js geometry instead of raw image-to-3D mesh output. The goal is to test whether a hand-authored procedural mesh can approach the Boxhead-style readability target from the current oblique camera without committing to a full actor-kit rewrite.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One standard zombie actor uses a revised Three.js mesh group with a clearer blocky silhouette, readable head/torso/arms/legs, hostile face direction, and grounded shadow from the in-game camera.
- [x] #2 The change is scoped to the standard zombie visual path and does not alter simulation, physics, AI, networking, enemy behavior, or brute/runner gameplay rules.
- [x] #3 A browser or rendered visual check captures the zombie from the actual game camera or an equivalent renderer view so the result can be judged visually.
- [x] #4 Canonical docs record the current conclusion of the one-zombie spike: whether procedural Three.js is promising enough for the full actor kit, and any unresolved art-production limitation.
- [x] #5 Focused rendering tests plus lint, typecheck, unit tests, and whitespace checks pass locally, or limitations are recorded in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the spike scoped to the standard zombie visual path in `app/game/rendering/three-renderer.ts` and leave simulation, physics, AI, networking, brute, and runner gameplay behavior unchanged.
2. Replace the standard zombie's simple placeholder group with a controlled procedural Three.js mesh: blocky head, torso, forward arms, separated legs/feet, face markers, clothing breaks, and grounded feet.
3. Add a focused rendering test that instantiates the standard zombie Three.js group and checks for a grounded directional multi-part silhouette.
4. Capture an actual local browser screenshot from `/game` after starting wave 1 to judge the result from the current game camera.
5. Update canonical visual-language docs and run lint, typecheck, unit tests, and whitespace validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented a standard zombie-only procedural mesh pass. The new zombie group uses 22 cuboid parts with separate skin, dark skin, cloth, bone, and hostile glow materials. It keeps the existing enemy render entity and asset alias contract, and branches only for non-brute, non-runner enemies; brute and runner visual paths remain on the existing model path.

Visual check captured from the local Worker app at `http://127.0.0.1:8787/game` after pressing Start run. Screenshot artifact: `tmp/task-44-zombie-browser.png`. Honest assessment: the new zombie is much more readable than the old placeholder and clearly has head/torso/arms/feet from the game camera, but it is not Boxhead-level final art by itself. It proves the procedural path can control silhouette and performance, while final polish still needs stronger concept/proportion/material direction.

Validation passed: `bun test tests/game-rendering.test.ts` (25 tests), `bun run lint`, `bun run typecheck`, `bun run test` (18 files / 133 tests), and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Prototyped one standard zombie actor using hand-authored procedural Three.js geometry. The change is scoped to the standard zombie visual path: simulation, physics, AI, networking, brute, and runner gameplay behavior are unchanged. Added a focused renderer test that instantiates the zombie mesh group and checks for a grounded, directional, multi-part silhouette. Updated canonical visual-language docs to state the current conclusion: procedural Three.js is suitable for combat-scale readability and controlled silhouettes, but final Boxhead-level art quality still depends on authored concept sheets, proportion tuning, animation poses, and material identity. Browser visual evidence was captured at `tmp/task-44-zombie-browser.png`. Validation passed: focused rendering tests, lint, typecheck, full unit tests, and whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
