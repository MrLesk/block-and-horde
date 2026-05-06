---
id: TASK-53
title: Fix procedural zombie head and foot visual artifacts
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-05 21:22'
updated_date: '2026-05-05 21:27'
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
    .backlog/tasks/task-53 -
    Fix-procedural-zombie-head-and-foot-visual-artifacts.md
priority: medium
ordinal: 21000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix two visual artifacts in the standard procedural zombie: the head appears to glitch/flicker from overlapping geometry, and the feet/boots read as detached from the legs. Keep this scoped to renderer-authored standard zombie geometry and animation poses without changing simulation, physics, brute, or runner behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The standard zombie head no longer uses coplanar or overlapping accent geometry that can z-fight in the game camera.
- [x] #2 The standard zombie boots read visually attached to the legs in idle, walk, and attack poses.
- [x] #3 The fix stays in lightweight procedural Three.js geometry and does not add runtime asset dependencies.
- [x] #4 Focused rendering tests cover the adjusted head/foot geometry or bounds.
- [x] #5 Local validation passes: focused rendering tests, lint, typecheck, full tests, and whitespace check, or limitations are recorded.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Moved standard zombie head accents off coplanar/embedded face planes: the top shade is now a raised cap, the side damage panel sits outside the side face, and eye/glint geometry protrudes from the front face. This removes likely z-fighting in the game camera.

Shifted standard zombie foot anchors backward under the legs and replaced the forward floating cuff with a pants cuff that overlaps the leg/boot stack, so boots read attached while still protruding forward.

Updated focused rendering test coverage to assert raised/protruding head accents and measurable leg/foot x-overlap plus vertical contact.

Browser smoke ran at `http://127.0.0.1:8790/game`; screenshot saved at `tmp/task-53-zombie-head-foot-fix.png`.

Validation passed: `bun test tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the two standard zombie visual artifacts by moving head accent boxes away from coplanar surfaces and aligning the boot/ankle stack under the legs. The head top shade, side damage panel, eyes, and glints now avoid z-fighting-prone overlap, and the boots now overlap the leg bounds enough to read attached in animation. Focused rendering tests cover the raised/protruding head accents and foot-to-leg overlap. Validation passed: focused rendering test, lint, typecheck, full test suite, whitespace check, and a local browser smoke screenshot at `tmp/task-53-zombie-head-foot-fix.png`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
