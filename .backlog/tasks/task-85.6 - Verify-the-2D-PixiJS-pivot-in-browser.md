---
id: TASK-85.6
title: Verify the 2D PixiJS pivot in browser
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:25'
updated_date: '2026-05-12 19:26'
labels:
  - verification
  - rendering
  - mobile
  - performance
  - tests
milestone: m-1
dependencies:
  - TASK-85.4
  - TASK-85.5
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/setup.md
modified_files:
  - tests
  - scripts
  - docs/visual-language.md
  - docs/setup.md
  - .backlog/tasks
parent_task_id: TASK-85
priority: high
ordinal: 1600
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run the completed PixiJS 2D pivot through real browser verification before the parent initiative is finalized. This task verifies the actual player-facing canvas output, generated sprite readability, touchscreen control availability, and dense-scene behavior rather than only unit tests. It should use the local Worker development path and keep the game authority model unchanged. If additional mockups or replacement visual assets are needed during verification, generate them with Codex image generation/imagegen and route them through the accepted asset pipeline instead of hand-editing final runtime art.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The local Worker dev app starts or is reused through the canonical command, and the playable game route loads successfully with the PixiJS renderer.
- [ ] #2 Browser inspection confirms a nonblank 2D canvas with readable generated sprites for players, zombies, props, pickups, projectiles/effects, and world markers after gameplay starts.
- [ ] #3 Screenshot or equivalent visual evidence is captured for normal desktop gameplay and reviewed for readability at expected combat scale.
- [ ] #4 A dense-scene browser smoke exercises the renderer scale path with large synthetic or real snapshot data and records approximate behavior and any environment limitation.
- [ ] #5 A mobile/touch viewport smoke confirms nipplejs controls appear on touchscreen-capable views and do not break starting or playing a run.
- [ ] #6 Console/runtime/network checks show no renderer-breaking errors, missing asset failures, or unexpected Three.js runtime usage.
- [ ] #7 Validation includes focused browser smoke scripts where available, lint, typecheck, full unit tests, cloudflare validation or documented limitation, and git diff whitespace checks before the parent task is finalized.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read completion notes from TASK-85.1 through TASK-85.5 and inspect the current PixiJS renderer, asset manifest, and touchscreen input code.
2. Start or reuse the canonical local Worker dev command and open the playable game route in a browser-capable path.
3. Capture and review desktop gameplay evidence for a nonblank readable PixiJS canvas using generated 2D sprites.
4. Run dense-scene browser smoke coverage and mobile/touch viewport smoke coverage for nipplejs controls.
5. Check console/runtime/network output for renderer-breaking errors, missing assets, or active Three.js runtime usage.
6. Run required validation, record evidence and limitations, and finalize the parent TASK-85 only after all child tasks are Done.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
