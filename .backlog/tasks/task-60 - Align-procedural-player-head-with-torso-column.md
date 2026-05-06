---
id: TASK-60
title: Align procedural player head with torso column
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 17:16'
updated_date: '2026-05-06 17:18'
labels:
  - rendering
  - threejs
  - player
  - visual-polish
dependencies: []
documentation:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - .backlog/tasks/task-60 - Align-procedural-player-head-with-torso-column.md
priority: medium
ordinal: 28000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the procedural player head back into the body column so the player no longer reads as having the head too far in front, matching the inline blocky silhouette direction used for zombies.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player head horizontal footprint is aligned with the torso column instead of protruding forward beyond the body.
- [x] #2 Player weapon arm/gun pose remains readable after the head shift.
- [x] #3 Focused rendering tests cover player head-to-torso alignment.
- [x] #4 Local validation passes or any limitation is recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved the procedural player head, helmet, and visor back into the torso column so the head no longer protrudes forward like the earlier zombie issue. Kept the existing weapon arm and gun offsets intact, and added focused rendering assertions that the player head/helmet/visor fit within the torso footprint while the gun pose remains readable. Verified with focused rendering tests, lint, typecheck, full tests, and git diff whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
