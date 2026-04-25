---
id: TASK-26.7
title: Add event-driven game audio
status: Done
assignee:
  - Codex
created_date: '2026-04-25 19:43'
updated_date: '2026-04-25 20:05'
labels:
  - gameplay
  - audio
  - runtime
milestone: m-0
dependencies:
  - TASK-25
  - TASK-26.2
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/rendering/pixi-renderer.ts
  - tests/game-runtime.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a first pass of game audio driven by host simulation events and local runtime state. Audio should improve gameplay readability for shots, impacts, pickups, zombie contact, explosions, wave starts, and downed/revive moments while remaining optional, browser-safe, and separate from gameplay authority.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Simulation events and local runtime state trigger distinct short audio cues for core gameplay moments: weapon fire, hit/impact, pickup, explosion, wave start/clear, player downed, and revive-related events when available.
- [x] #2 Audio starts only from an allowed user gesture path and handles browser autoplay constraints without blocking gameplay or adding compatibility shims.
- [x] #3 Audio logic is bounded, deterministic in cue selection where practical, and does not influence simulation state, networking, rendering authority, or input handling.
- [x] #4 Focused tests cover event-to-audio cue mapping and runtime lifecycle/cleanup behavior without requiring real audio playback.
- [x] #5 Canonical docs describe audio as presentation driven by host events; lint, typecheck, unit tests, browser smoke, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, TASK-26/TASK-26.7, docs/visual-language.md, docs/protocol.md, GameRuntimeShell, rendering event/effect code, and runtime tests.
2. Build on completed TASK-26.2 event vocabulary. Keep audio as browser/runtime presentation only; it must not affect simulation, networking authority, rendering authority, or input handling.
3. Add a bounded event-to-cue mapping and a browser-safe audio runtime that starts from user gesture paths and cleans up with the game runtime.
4. Cover audio mapping and lifecycle without requiring real audio playback in tests.
5. Keep write scope mostly to new audio module(s), GameRuntimeShell wiring, focused tests, and minimal canonical docs. Avoid simulation, rendering effect logic, HUD, and spawn telegraph code.
6. Run targeted tests plus lint/typecheck/unit validation as feasible, then update TASK-26.7 AC/DoD/final summary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery before implementation: classified L1 because the change is bounded to audio presentation, GameRuntimeShell wiring, focused tests, and minimal docs. Closest pattern is the renderer's pure mapping from host events/snapshot deltas into transient presentation, with runtime tests using fake targets and no real browser media. Implementation will keep Web Audio unlocked only from explicit gesture listeners and will not touch simulation, multiplayer, rendering effect code, HUD, spawn, weapon, or revive behavior.

Implemented event-driven audio presentation in a new app/game/audio module and wired it from GameRuntimeShell. Validation completed: focused audio/runtime tests passed, lint passed, typecheck passed, full unit suite passed, git diff --check passed, multi-client browser smoke passed against http://127.0.0.1:8791, and Cloudflare dry-run validation passed. The in-app browser backend was unavailable in this session, so browser smoke used the repository CDP-based multi-client validation script.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added first-pass event-driven game audio as runtime presentation only. The new audio module maps host simulation events and local snapshot deltas into bounded cues for weapon fire, impacts/hits, pickups, explosions, wave start/clear, player downed, and revive hooks, then plays short synthesized Web Audio tones only after a user gesture unlock. GameRuntimeShell now creates/cleans up the audio runtime, unlocks from keydown/pointerdown gesture paths, feeds frame events/snapshot deltas to audio, and captures start-match wave events without touching simulation, networking, rendering authority, HUD behavior, spawn telegraphs, weapon identity, or revive behavior.

Updated canonical visual/protocol docs to describe audio as optional host-event/snapshot-derived presentation. Added focused cue-mapping and fake AudioContext lifecycle tests plus runtime shell coverage for audio wiring and cleanup.

Validation: `bun test tests/game-audio.test.ts tests/game-runtime.test.ts` passed; `bun run lint` passed; `bun run typecheck` passed; `bun run test` passed; `git diff --check` passed; `bun run validate:multi-client -- --url http://127.0.0.1:8791 --timeout 45000` passed; `bun run validate:cloudflare` passed with existing non-fatal sourcemap and chunk-size warnings. In-app browser smoke could not run because no Codex IAB backend was discovered, so the repo CDP browser smoke was used instead.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
