---
id: TASK-38.3
title: Verify Three.js game scene in browser
status: Done
assignee:
  - Codex
created_date: '2026-04-29 17:32'
updated_date: '2026-04-29 17:51'
labels:
  - verification
  - rendering
dependencies:
  - TASK-38.2
documentation:
  - docs/setup.md
modified_files:
  - tests
  - docs/visual-language.md
parent_task_id: TASK-38
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run and inspect the local game after the Three.js pivot. The goal is to verify the actual canvas output, not only unit tests: the game must be visually checked for nonblank rendering, actor orientation, camera framing, and readable arena composition on the local Worker dev URL.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 bun run dev is started or reused through the local Worker dev command, and /game loads successfully.
- [x] #2 Browser inspection confirms the Three.js canvas is nonblank and the scene contains visible floor, walls/props, players, enemies, pickups/projectiles/effects when gameplay starts.
- [x] #3 A captured screenshot or equivalent browser evidence is produced and reviewed before declaring the task done.
- [x] #4 Console/network checks do not show renderer-breaking errors.
- [x] #5 Lint, typecheck, tests, and browser verification results are recorded in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Start or reuse bun run dev on the local Worker URL.
2. Open /game in an automated browser path and capture a screenshot after the Three.js renderer mounts.
3. Interact with the page enough to start gameplay if needed and inspect the screenshot for nonblank scene, floor, actors, props, and 3D orientation.
4. Check console/network output for renderer-breaking errors.
5. Run lint, typecheck, tests, and record browser verification before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started bun run dev and verified local Worker /game returned HTTP 200. Browser verification used Chrome DevTools Protocol with WebGL enabled via SwiftShader because the first headless run with disabled GPU correctly failed to create a WebGL context. The successful run loaded /game with one canvas, clicked Start run, reached FIGHTING state with 6 threats, captured tmp/task-38-three-game-started.png, and reported no Runtime.exceptionThrown or console error/assert events. Visual review confirmed a nonblank Three.js canvas with floor, walls/props, barrels, crates, player, enemies, shadows, and 3D actor orientation. Validation passed after browser QA: bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified the Three.js game scene in a browser path against the local Worker dev server. bun run dev is running at http://127.0.0.1:8787 and /game returned HTTP 200. Browser QA used Chrome DevTools Protocol with WebGL enabled via SwiftShader; the first disabled-GPU headless attempt failed to create WebGL, which confirmed the test needed a WebGL-capable browser path.

The successful browser run loaded /game with one canvas, clicked Start run, reached FIGHTING state with 6 threats, captured tmp/task-38-three-game-started.png, and reported no Runtime.exceptionThrown or console error/assert events. Visual review confirmed a nonblank Three.js scene with floor, walls/props, barrels, crates, player, enemies, shadows, and actor orientation as 3D mesh rotation rather than flat sprite rotation.

Validation passed after browser QA: bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
