---
id: TASK-58
title: Align procedural zombie head with body column
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 15:54'
updated_date: '2026-05-06 15:58'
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
  - .backlog/tasks/task-58 - Align-procedural-zombie-head-with-body-column.md
priority: medium
ordinal: 26000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the standard procedural zombie head placement so the head reads stacked with the torso in the Boxhead-style body column. Keep the face details on the front of the head, preserve the existing forward-arm silhouette, and keep the change scoped to lightweight procedural Three.js geometry and focused rendering tests.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Standard zombie head core is centered over the torso core in the body column at rest.
- [x] #2 Jaw/front face details remain attached to the front of the aligned head without making the full head block read detached.
- [x] #3 Existing forward-arm silhouette and inline lower-body constraints remain intact.
- [x] #4 Implementation stays procedural Three.js with no new runtime asset or texture dependencies.
- [x] #5 Focused rendering tests cover head-to-torso alignment; required validation passes or limitations are recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Aligned the standard procedural zombie head core with the torso core so the head reads as part of the same Boxhead-style body column at rest. Moved the jaw/front detail forward just enough to attach to the face without shifting the full head block, and kept the existing forward arms and inline lower-body constraints intact. Added focused rendering assertions for head-to-torso center alignment and jaw attachment. Verified with focused rendering tests, desktop and mobile browser screenshots, screenshot pixel checks, lint, typecheck, full test suite, and git diff whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
