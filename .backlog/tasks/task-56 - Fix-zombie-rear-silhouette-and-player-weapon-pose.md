---
id: TASK-56
title: Fix zombie rear silhouette and player weapon pose
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 06:03'
updated_date: '2026-05-06 06:13'
labels:
  - art
  - rendering
  - threejs
  - player
  - zombie
dependencies: []
documentation:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - >-
    .backlog/tasks/task-56 -
    Fix-zombie-rear-silhouette-and-player-weapon-pose.md
priority: medium
ordinal: 24000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the standard procedural zombie and player model based on visual feedback: reduce the oversized/odd zombie back/torso read, and rework the main player weapon pose so an arm clearly holds the gun instead of the weapon/body silhouette reading like an inappropriate protrusion. Keep this scoped to renderer-authored procedural geometry and tests; do not change simulation, physics, gameplay, networking, or runtime asset loading.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The standard zombie torso/back reads smaller and less odd at the current oblique game camera scale while preserving the approved zombie head/forward-arm silhouette.
- [x] #2 The main player weapon pose shows an arm/hand holding the gun and no longer reads as a central body protrusion at combat scale.
- [x] #3 The fix remains lightweight procedural Three.js geometry and adds no runtime model or texture dependencies.
- [x] #4 Focused rendering tests cover the adjusted zombie torso/back proportions and player weapon/arm silhouette.
- [x] #5 Local validation passes: focused rendering tests, lint, typecheck, full tests, and whitespace check, or limitations are recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Shrank the standard zombie torso core and pulled the shoulders inward so the rear silhouette no longer dominates the head/forward arms. Reworked the player procedural pose by moving the gun off the body centerline and adding a visible weapon-side arm plus hand overlap. Added focused rendering assertions for the smaller zombie torso/back proportions and player weapon/arm silhouette. Verified with focused rendering tests, desktop and mobile browser screenshots, screenshot pixel checks, lint, typecheck, full test suite, and git diff whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
