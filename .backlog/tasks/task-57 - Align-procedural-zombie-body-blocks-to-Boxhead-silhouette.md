---
id: TASK-57
title: Align procedural zombie body blocks to Boxhead silhouette
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 06:42'
updated_date: '2026-05-06 06:48'
labels:
  - art
  - rendering
  - threejs
  - zombie
dependencies: []
documentation:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - >-
    .backlog/tasks/task-57 -
    Align-procedural-zombie-body-blocks-to-Boxhead-silhouette.md
priority: medium
ordinal: 25000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the standard procedural zombie toward a Boxhead-style inline block silhouette: make the zombie slightly taller, keep torso/legs/feet/hands aligned under the body, connect shoes directly to leg bottoms, and preserve only arms/head tilt as extensions beyond the main body. Keep the change scoped to lightweight procedural Three.js geometry and focused rendering tests.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Standard zombie reads slightly taller at current game camera scale without changing gameplay scale contracts.
- [x] #2 Torso, legs, and shoes are vertically connected and stay inside the torso side-to-side width; feet no longer protrude beyond the body as separate offset blocks.
- [x] #3 Hands sit in line with the arm ends instead of adding extra off-axis width; only forward arms and tilted head extend beyond the body silhouette.
- [x] #4 Implementation stays procedural Three.js with no new runtime asset or texture dependencies.
- [x] #5 Focused rendering tests cover inline lower-body bounds and hand/arm alignment; required validation passes or limitations are recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Adjusted the standard procedural zombie toward a Boxhead-style stacked silhouette: raised the body/head for a slightly taller read, aligned legs and shoes directly under the torso, narrowed the shoe blocks so they do not exceed torso bounds, and simplified hand/claw blocks so they stay in line with the arm ends. Added focused rendering assertions for taller bounds, inline lower-body x/z limits, foot-leg connection, and hand/arm alignment. Verified with focused rendering tests, desktop and mobile browser screenshots, screenshot pixel checks, lint, typecheck, full test suite, and git diff whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
