---
id: TASK-38.3
title: Verify Three.js game scene in browser
status: To Do
assignee: []
created_date: '2026-04-29 17:32'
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
- [ ] #1 bun run dev is started or reused through the local Worker dev command, and /game loads successfully.
- [ ] #2 Browser inspection confirms the Three.js canvas is nonblank and the scene contains visible floor, walls/props, players, enemies, pickups/projectiles/effects when gameplay starts.
- [ ] #3 A captured screenshot or equivalent browser evidence is produced and reviewed before declaring the task done.
- [ ] #4 Console/network checks do not show renderer-breaking errors.
- [ ] #5 Lint, typecheck, tests, and browser verification results are recorded in the task final summary.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
