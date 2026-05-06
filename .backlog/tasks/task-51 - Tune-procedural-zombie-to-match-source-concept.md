---
id: TASK-51
title: Tune procedural zombie to match source concept
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-05 21:02'
updated_date: '2026-05-05 21:15'
labels:
  - art
  - rendering
  - threejs
  - zombie
dependencies:
  - TASK-50
documentation:
  - docs/visual-language.md
  - tmp/art-pipeline/ai3d-zombie-3daistudio-multiview-inputs-clean.png
  - >-
    .backlog/tasks/task-50 -
    Replace-Tripo-zombie-with-from-scratch-animated-blocky-actor.md
modified_files:
  - app/game/rendering/three-renderer.ts
  - docs/visual-language.md
  - tests/game-rendering.test.ts
  - .backlog/tasks/task-51 - Tune-procedural-zombie-to-match-source-concept.md
priority: medium
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the from-scratch standard zombie actor so it more closely matches the cleaned 2D multi-view zombie concept used during the earlier 3D model investigation. Keep the actor renderer-authored and lightweight; preserve renderer-owned animation and do not reintroduce Tripo, GLB loading, AI-generated runtime models, simulation changes, physics changes, AI changes, networking changes, or brute/runner gameplay changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The standard zombie silhouette more closely matches the source concept: oversized square head, compact torso, forward arms, separated legs, and blocky boots are readable from the current game camera.
- [x] #2 The material/color layout reflects the concept: pale green skin, dark torn shirt, brown pants, dark boots, red hostile eyes, and damage/torn-cloth accent patches are visible without texture assets.
- [x] #3 Idle, walk, and attack poses still work after the proportion changes and keep the forward zombie arm language from the reference.
- [x] #4 The implementation stays lightweight procedural Three.js geometry and does not add GLB/GLTF/runtime model loading or image-texture dependencies.
- [x] #5 Brute and runner rendering/gameplay behavior remain unchanged except for shared helper code that does not alter their rules.
- [x] #6 Focused rendering tests are updated to cover the revised concept-matching parts and animation poses.
- [x] #7 Local validation passes: targeted rendering tests, lint, typecheck, full unit tests, and whitespace check, or any limitation is explicitly recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved plan:
1. Keep the TASK-50 renderer-authored zombie architecture and edit only the standard zombie path in `app/game/rendering/three-renderer.ts` plus focused tests/docs if needed.
2. Rework standard zombie proportions toward the source concept: larger near-cube pale head, lower compact dark shirt torso, slimmer brown legs, heavier dark boots, and longer forward arms with blocky hands/claws.
3. Add simple concept-like accent geometry instead of textures: red eye strip/eyes, pale head highlights, shirt damage patches, exposed undershirt/skin tears, pants patches, and boot bands. Keep mesh count bounded and use existing material patterns.
4. Preserve idle/walk/attack animation by updating the named part base poses and pose deltas to fit the new proportions. Attack should read as a forward reach, not a generic lunge.
5. Keep brute and runner branches untouched except for shared helpers if absolutely necessary.
6. Update rendering tests to check the larger square head, torso/clothing/color part presence via named parts/mesh counts, forward-arm/boot silhouette, and animation pose deltas. Re-run targeted rendering tests, lint, typecheck, full tests, and `git diff --check`.

Context Hunter micro-brief: L1 bounded visual behavior in one renderer module plus tests. Closest analog is the current procedural zombie from TASK-50 and existing player/brute/runner primitive construction. Main risk is overfitting to the front concept while hurting in-game oblique readability; the in-game camera screenshot will be the final practical check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Refined the standard zombie procedural mesh toward the cleaned 2D concept: larger pale cube head, dark torn shirt, brown pants, heavy boots, forward arms/hands, red eyes, teeth, and small damage/patch geometry. Brute and runner model branches were not changed.

Updated focused rendering coverage for the concept-matched standard zombie: named part presence, bounded mesh count, large square head, forward arm reach, expected concept colors, and overall bounds.

Browser smoke ran on http://127.0.0.1:8789/game via `BLOCK_AND_HORDE_DEV_PORT=8789 bun run dev`; screenshot saved at `tmp/task-51-concept-zombies.png`. The first active-wave frame shows spawn tint, and a later frame confirms the active zombie reads as green/procedural behind the run-over overlay.

Validation on current working tree: `bun test tests/game-rendering.test.ts tests/game-assets.test.ts` passed earlier after code edits; final validation passed `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.

Additional runtime screenshot with the later active-green zombie visible behind the run-over overlay saved at `tmp/task-51-concept-zombies-active.png`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tuned the standard procedural zombie to more closely match the cleaned 2D source concept while keeping it lightweight and renderer-authored. The standard zombie now has an oversized pale-green cube head, dark torn shirt, brown pants, dark boots, forward arms/hands, red eyes, teeth, and simple patch/damage geometry; idle/walk/attack poses were adjusted around the new named parts. Brute and runner behavior stayed separate. Focused rendering tests and visual-language docs now cover the concept-matched standard zombie. Validation passed: targeted rendering/assets tests, lint, typecheck, full unit suite, whitespace check, and a local browser smoke screenshot at `tmp/task-51-concept-zombies.png`.

Additional runtime screenshot: `tmp/task-51-concept-zombies-active.png`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
