---
id: TASK-28.5
title: Upgrade game audio to proper sound assets
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:52'
updated_date: '2026-04-25 22:51'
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
- [x] #1 Core gameplay moments use distinct, short, polished sound assets or asset-backed playback rather than only oscillator tones.
- [x] #2 Audio unlock, cue limiting, cleanup, and muted/failure-safe behavior remain browser-safe and gameplay-independent.
- [x] #3 The selected audio playback approach follows the TASK-28.1 library decision and does not add duplicate fallback paths.
- [x] #4 Focused tests cover cue mapping, runtime lifecycle, and asset/manifest expectations without requiring real speaker playback.
- [x] #5 Canonical visual/audio docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use native WebAudio buffer playback with committed short WAV assets under public/assets/game/v1/audio instead of runtime oscillator synthesis; do not install new packages during this task.
2. Add reproducible source generation notes/scripts under assets/source/game/audio and document ownership/attribution.
3. Update app/game/audio/index.ts so cue mapping stays event/snapshot-derived but playback loads, decodes, limits, mixes, and cleans up audio buffers after user gesture unlock.
4. Update focused audio tests to cover cue mapping, asset manifest/file expectations, buffer playback lifecycle, cooldown limiting, and failure-safe behavior without speaker playback.
5. Update canonical audio docs, run targeted audio/runtime tests plus lint, typecheck, full tests, whitespace checks, then finalize and commit TASK-28.5.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced runtime oscillator synthesis with asset-backed native WebAudio buffer playback. Added committed WAV cues under public/assets/game/v1/audio and deterministic source generator under assets/source/game/audio/v1, with attribution. Runtime now unlocks after user gesture, loads/decodes cue assets, plays AudioBufferSource nodes through a master gain, limits cue rate, drops unavailable assets silently, and cleans up buffers/context on destroy. Validation passed: bun test tests/game-audio.test.ts tests/game-runtime.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved game audio from live oscillator synthesis to committed, asset-backed WAV cues decoded into native WebAudio buffers after browser user-gesture unlock. Cue mapping remains driven by host gameplay events and local snapshot deltas, and audio stays optional presentation that cannot affect simulation, networking, input, rendering authority, or match lifecycle.

Added deterministic audio source generation under assets/source/game/audio/v1, committed runtime WAV exports under public/assets/game/v1/audio, and recorded attribution. Updated stack, visual-language, and protocol docs to describe the native WebAudio buffer approach. Focused tests now verify cue mapping, WAV asset existence, buffer playback lifecycle, cue limiting, cleanup, and autoplay rejection behavior without real speaker playback.

Validation passed: bun test tests/game-audio.test.ts tests/game-runtime.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
