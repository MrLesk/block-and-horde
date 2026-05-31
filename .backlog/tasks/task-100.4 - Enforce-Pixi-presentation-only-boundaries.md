---
id: TASK-100.4
title: Enforce Pixi presentation-only boundaries
status: Done
assignee:
  - Codex
created_date: '2026-05-31 21:32'
updated_date: '2026-06-01 00:34'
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
modified_files:
  - docs/bevy-lightyear-runtime.md
  - docs/gameplay.md
  - docs/stack.md
  - docs/visual-language.md
  - tests/game-rendering.test.ts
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
- [x] #1 Stack and simulation docs consistently name PixiJS as the current presentation renderer and Bevy as the gameplay authority.
- [x] #2 Architecture tests or equivalent validation prevent renderer/presentation modules from importing the gameplay authority runtime or legacy runtime bridge.
- [x] #3 Renderer/presentation tests cover interpolation and visual effects as snapshot/event-derived behavior rather than authoritative gameplay mutation.
- [x] #4 No canonical docs describe Three.js, Rapier, or renderer-owned gameplay as current truth.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Updated stack/runtime docs so PixiJS is the current renderer and Bevy is the gameplay authority. Added renderer architecture tests that keep Pixi/HUD/presentation modules out of Bevy, simulation-core, legacy game-core, and local-playable authority imports. Added render-frame interpolation coverage that proves display positions are derived from snapshots without mutating authoritative snapshots.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PixiJS is now documented and tested as presentation-only. Canonical docs no longer present Three.js or Rapier as current truth, and renderer/presentation modules are guarded against authority-runtime imports. Verification passed with lint, typecheck, unit tests, format/diff check, and multi-client validation.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
