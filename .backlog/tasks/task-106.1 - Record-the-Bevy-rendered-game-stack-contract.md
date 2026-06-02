---
id: TASK-106.1
title: Record the Bevy-rendered game stack contract
status: To Do
assignee: []
created_date: '2026-06-02 19:00'
labels:
  - bevy
  - renderer
  - docs
  - architecture
dependencies: []
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/protocol.md
modified_files:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/protocol.md
  - .backlog/tasks/task-106 - Migrate-active-game-presentation-to-Bevy.md
parent_task_id: TASK-106
priority: high
ordinal: 123000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the stack decision explicit before implementation work: Block & Horde should move from Bevy gameplay plus PixiJS presentation to a Bevy-rendered browser game. Update canonical docs so future implementers know which parts Bevy owns, which parts Nuxt/TypeScript still own, and which PixiJS concepts are being retired. This task should not implement runtime rendering code; it defines the current architecture target for the migration while preserving the host-browser authority, WebRTC/Lightyear room topology, and Cloudflare signaling-only boundary.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/stack.md states Bevy is the target active game scene runtime and presentation owner for the migrated game, while Nuxt remains the website/lobby/shell/signaling surface.
- [ ] #2 docs/bevy-lightyear-runtime.md no longer describes the Bevy runtime as permanently headless; it describes the migration target and any still-open implementation gaps in current-state language.
- [ ] #3 docs/visual-language.md keeps the 2D top-down art direction and asset workflow compatible with Bevy rendering without exposing PixiJS as the canonical renderer.
- [ ] #4 docs/protocol.md and docs/simulation.md preserve host-browser authority, guest input, Lightyear raw-link transport, and renderer-facing snapshot concepts only where still needed by the migration.
- [ ] #5 The task records unresolved implementation questions explicitly instead of pretending the renderer migration is already complete.
- [ ] #6 No runtime code or dependency changes are made in this documentation-only stack contract slice.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
