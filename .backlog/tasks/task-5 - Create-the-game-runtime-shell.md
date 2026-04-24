---
id: TASK-5
title: Create the game runtime shell
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - game
  - runtime
  - frontend
milestone: MVP foundation
dependencies:
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the browser game runtime boundary inside the Nuxt app. This task owns the client-only game route and runtime mount that later simulation, rendering, input, physics, and networking tasks plug into while keeping game state separate from UI state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A client-only game route exists and can mount and unmount the game runtime cleanly.
- [ ] #2 The runtime has explicit lifecycle handling for start, stop, resize, focus or blur, and cleanup.
- [ ] #3 The runtime separates browser or UI shell state from game simulation state.
- [ ] #4 Keyboard input is captured through a runtime-owned input layer without hard-coding product-specific combat behavior beyond placeholder movement intent.
- [ ] #5 A minimal placeholder scene renders in the game route so mounting, resizing, and teardown can be verified visually.
- [ ] #6 Unit or integration tests cover lifecycle behavior that can be tested without a real browser canvas.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
