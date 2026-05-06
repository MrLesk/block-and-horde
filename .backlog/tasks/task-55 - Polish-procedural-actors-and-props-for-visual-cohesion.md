---
id: TASK-55
title: Polish procedural actors and props for visual cohesion
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-05 21:53'
updated_date: '2026-05-05 22:00'
labels:
  - art
  - rendering
  - threejs
  - props
dependencies: []
documentation:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
  - >-
    .backlog/tasks/task-55 -
    Polish-procedural-actors-and-props-for-visual-cohesion.md
priority: medium
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run a shallow visual-cohesion pass across non-standard-zombie procedural art: players, brute and runner enemy variants, and main props/pickups. Keep the work renderer-authored and camera-scale focused; do not change simulation, physics, gameplay, networking, runtime asset loading, or the standard zombie's current approved silhouette except where shared helpers require stable bounds.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player procedural models read less template-like and more cohesive with the blocky hostile actors at the current oblique camera scale.
- [x] #2 Brute and runner variants have distinct procedural silhouettes and hostile color language rather than looking like minimally scaled generic enemies.
- [x] #3 Core props and pickups, including crates, barrels, walls, health/ammo/weapon/grenade pickups, read less odd and use simple camera-readable blocky geometry.
- [x] #4 The pass stays lightweight procedural Three.js geometry and adds no runtime model/texture dependencies.
- [x] #5 Focused rendering tests cover representative actor, enemy-variant, prop, and pickup geometry signatures/bounds/colors.
- [x] #6 Local validation passes: focused rendering tests, lint, typecheck, full tests, and whitespace check, or limitations are recorded.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ran a shallow procedural cohesion pass across non-standard-zombie runtime art: player models now have clearer blocky body/helmet/weapon/feet structure while preserving existing player color language.

Reworked brute and runner procedural variants into distinct silhouettes: brute is wider/heavier with larger fists and boots; runner is slimmer and sharper with longer arms and smaller body proportions.

Improved core props and pickups with camera-readable top faces, side trim, bases, and raised shape icons. Crate details were adjusted after live smoke because the first corner-stud pass read like faces at game scale.

Updated focused rendering coverage for representative player, brute, runner, wall, crate, barrel, and pickup geometry. Updated visual-language docs to record the chunky silhouette/raised-icon rule for procedural art.

Browser smoke ran at `http://127.0.0.1:8792/game`; screenshot saved at `tmp/task-55-procedural-cohesion-pass.png`.

Validation passed: `bun test tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed a shallow procedural art cohesion pass across players, brute/runner variants, and main props/pickups. Players now read more like intentional blocky actors, brute and runner have clearer distinct silhouettes, and props/pickups use larger top-face, trim, base, and raised-icon cues instead of placeholder cube reads. The standard zombie silhouette was left intact. Focused rendering tests and visual-language docs were updated. Validation passed: focused rendering test, lint, typecheck, full test suite, whitespace check, and local browser smoke screenshot at `tmp/task-55-procedural-cohesion-pass.png`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
