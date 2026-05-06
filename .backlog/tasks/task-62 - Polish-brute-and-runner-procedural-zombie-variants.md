---
id: TASK-62
title: Polish brute and runner procedural zombie variants
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 20:30'
updated_date: '2026-05-06 20:38'
labels:
  - rendering
  - threejs
  - enemies
  - visual-polish
dependencies: []
documentation:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
modified_files:
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - tests/game-weapons.test.ts
  - docs/visual-language.md
  - >-
    .backlog/tasks/task-62 -
    Polish-brute-and-runner-procedural-zombie-variants.md
priority: medium
ordinal: 30000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bring the brute and runner enemy variants up to the same visual quality as the standard zombie and player procedural models. Replace the older simple block silhouettes with named, cohesive blocky parts, aligned heads, connected arms/hands, inline legs/feet, and readable variant-specific proportions/colors without changing enemy simulation behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Brute variant uses a richer named-part block model with head aligned to the torso column and feet/legs inline with the body footprint.
- [x] #2 Runner/orange variant uses a richer named-part block model with head aligned to the torso column and feet/legs inline with the body footprint.
- [x] #3 Both variants keep their distinct silhouettes: brute larger/wider/taller, runner slimmer/faster-looking/orange-tinted.
- [x] #4 Focused rendering tests cover variant part names, mesh counts, head alignment, connected arms/hands, inline lower body, and relative silhouette differences.
- [x] #5 Local validation passes or limitations are recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the older simple brute and runner enemy variant models with richer named-part procedural zombie variants. Brute now uses larger aligned torso/head parts, connected arms/hands, inline legs/feet, and distinct larger/wider proportions; runner now uses a slimmer orange base material with aligned head/body, connected arms/hands, inline legs/feet, and preserved narrow silhouette. Updated visual-language docs to state enemy variants follow the same blocky construction constraints as the base zombie. Added focused rendering tests for variant part names, mesh counts, head alignment, arm overlap, hand/claw extension, inline lower body, material colors, and relative brute/runner silhouettes. During full validation, corrected the grenade bounce-era test assertion to check knockback magnitude rather than positive x direction. Verified with focused rendering and weapon tests, lint, typecheck, full test suite, and git diff whitespace check. Browser smoke screenshot was attempted, but Chrome DevTools was unavailable in this session; the local worker started cleanly and was stopped.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
