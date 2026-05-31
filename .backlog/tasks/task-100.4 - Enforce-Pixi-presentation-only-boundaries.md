---
id: TASK-100.4
title: Enforce Pixi presentation-only boundaries
status: To Do
assignee:
  - Codex
created_date: '2026-05-31 21:32'
labels:
  - architecture
  - rendering
  - runtime
dependencies:
  - TASK-100.3
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/visual-language.md
parent_task_id: TASK-100
priority: high
ordinal: 111000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add explicit architectural guardrails so PixiJS, Vue shells, HUD, audio, and input capture can present state and emit input intent but cannot own gameplay rules or authoritative entity lifecycle.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Stack and simulation docs consistently name PixiJS as the current presentation renderer and Bevy as the gameplay authority.
- [ ] #2 Architecture tests or equivalent validation prevent renderer/presentation modules from importing the gameplay authority runtime or legacy runtime bridge.
- [ ] #3 Renderer/presentation tests cover interpolation and visual effects as snapshot/event-derived behavior rather than authoritative gameplay mutation.
- [ ] #4 No canonical docs describe Three.js, Rapier, or renderer-owned gameplay as current truth.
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
