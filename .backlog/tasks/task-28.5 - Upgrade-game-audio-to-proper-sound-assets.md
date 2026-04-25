---
id: TASK-28.5
title: Upgrade game audio to proper sound assets
status: To Do
assignee: []
created_date: '2026-04-25 21:52'
labels:
  - audio
  - runtime
  - assets
milestone: m-0
dependencies:
  - TASK-28.1
documentation:
  - AGENTS.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/game/audio/index.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests/game-audio.test.ts
  - tests/game-runtime.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move beyond purely synthetic oscillator cues by adding proper short sound assets and playback/mixing suitable for browser gameplay. Audio remains optional runtime presentation derived from host events and local snapshot deltas; it must not affect simulation, networking, rendering authority, or input handling.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Core gameplay moments use distinct, short, polished sound assets or asset-backed playback rather than only oscillator tones.
- [ ] #2 Audio unlock, cue limiting, cleanup, and muted/failure-safe behavior remain browser-safe and gameplay-independent.
- [ ] #3 The selected audio playback approach follows the TASK-28.1 library decision and does not add duplicate fallback paths.
- [ ] #4 Focused tests cover cue mapping, runtime lifecycle, and asset/manifest expectations without requiring real speaker playback.
- [ ] #5 Canonical visual/audio docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
