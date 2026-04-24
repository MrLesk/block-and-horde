---
id: TASK-7
title: Render simulation state with PixiJS
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - game
  - rendering
  - pixi
milestone: MVP foundation
dependencies:
  - TASK-5
  - TASK-6
  - TASK-14
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Connect the game runtime to PixiJS rendering. Rendering should read from simulation state and present a polished 2D top-down arena without driving gameplay decisions. Keep the renderer replaceable enough that simulation tests remain independent of canvas/WebGL.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 PixiJS is integrated into the client-only game runtime and cleans up GPU/canvas resources on unmount.
- [ ] #2 The renderer displays players, enemies, projectiles, arena objects, pickups, and effects from simulation state.
- [ ] #3 Camera behavior follows the local player or host-selected view without mutating gameplay state.
- [ ] #4 Render interpolation smooths host/simulation snapshots without changing authoritative state.
- [ ] #5 The renderer supports responsive resizing and maintains playable framing across common desktop and mobile viewport sizes.
- [ ] #6 Automated tests cover render adapter behavior where practical, and manual/browser verification steps are documented for canvas-specific behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
