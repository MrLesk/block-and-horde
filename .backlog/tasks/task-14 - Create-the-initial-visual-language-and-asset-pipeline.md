---
id: TASK-14
title: Create the initial visual language and asset pipeline
status: To Do
assignee: []
created_date: '2026-04-24 20:06'
updated_date: '2026-04-24 20:24'
labels:
  - art
  - assets
  - rendering
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 6500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Define and create the first coherent visual direction for Block & Horde and the asset workflow needed by the game renderer. The result should support a 2D top-down game with a modern blocky arena style without copying protected Boxhead assets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A canonical visual direction document or section exists under docs/ and defines the first playable art style, camera feel, readability goals, and asset constraints.
- [ ] #2 The repo has a clear location and naming convention for source assets, generated runtime assets, and attribution or license notes.
- [ ] #3 Initial placeholder or production-ready assets exist for the player, enemies, projectiles, pickups, arena objects, breakables, explosions, and UI markers needed by the first playable combat loop.
- [ ] #4 The asset workflow supports PixiJS-friendly runtime loading through atlases or another documented package format.
- [ ] #5 The visual direction avoids using original Boxhead assets or protected branding while preserving the intended top-down cooperative arena feel.
- [ ] #6 Renderer or game tasks can consume the assets without hard-coding file paths throughout the codebase.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
