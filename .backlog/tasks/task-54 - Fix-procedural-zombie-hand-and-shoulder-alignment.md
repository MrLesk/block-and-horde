---
id: TASK-54
title: Fix procedural zombie hand and shoulder alignment
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-05 21:46'
updated_date: '2026-05-05 21:50'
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
    .backlog/tasks/task-54 -
    Fix-procedural-zombie-hand-and-shoulder-alignment.md
priority: medium
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Refine the standard procedural zombie so fingers sit on the upper/front side of the hands and arms read attached to the torso/shoulders. Keep this scoped to renderer-authored standard zombie geometry and animation poses without changing simulation, physics, brute, or runner behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Standard zombie finger/claw geometry reads on the upper/front side of each hand rather than hanging from the bottom in the game camera.
- [x] #2 Standard zombie arm groups overlap or closely meet the torso/shoulder silhouette so arms no longer read detached in idle, walk, or attack poses.
- [x] #3 The fix remains lightweight procedural Three.js geometry with no runtime asset dependencies.
- [x] #4 Focused rendering tests cover hand/finger placement and arm-to-torso attachment bounds.
- [x] #5 Local validation passes: focused rendering tests, lint, typecheck, full tests, and whitespace check, or limitations are recorded.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Moved standard zombie arm anchors inward and widened the shirt sleeve shoulder block so arm bounds overlap the torso side while preserving the broad silhouette from the game camera.

Moved the three finger/claw boxes from the underside of the hand to the upper/front side of the hand, with y-bounds above the palm instead of below it.

Reduced attack-pose z separation so the arms continue to read attached during the forward reach.

Updated focused rendering tests to assert torso/arm z-overlap on both sides and finger bounds above the hand. No canonical docs were changed because this is a narrow geometry polish to the already documented procedural zombie.

Browser smoke ran at `http://127.0.0.1:8791/game`; screenshot saved at `tmp/task-54-zombie-hand-shoulder-fix.png`.

Validation passed: `bun test tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed standard zombie hand and shoulder alignment. Fingers/claws now sit on the upper/front side of each hand, arm anchors and shoulder sleeves now overlap the torso so arms no longer read detached, and attack pose z-spread was reduced to keep the forward reach connected. Focused rendering tests cover arm-to-torso overlap and finger placement. Validation passed: focused rendering test, lint, typecheck, full test suite, whitespace check, and a local browser smoke screenshot at `tmp/task-54-zombie-hand-shoulder-fix.png`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
