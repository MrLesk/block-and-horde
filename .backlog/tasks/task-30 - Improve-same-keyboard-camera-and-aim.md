---
id: TASK-30
title: Improve same-keyboard camera and aim
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:01'
updated_date: '2026-04-26 10:04'
labels:
  - runtime
  - controls
  - rendering
dependencies: []
documentation:
  - docs/gameplay.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/runtime/keyboard-input.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make same-keyboard local co-op use keyboard-only player control and shared camera framing so both local players stay visible without relying on mouse aim.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local same-keyboard game camera targets both local players instead of following only player 1.
- [x] #2 Player 1 no longer uses mouse/pointer aim in the same-keyboard runtime; keyboard movement/current facing drives aim when no separate aim input exists.
- [x] #3 Runtime, local-playable, and canonical gameplay docs are updated; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove pointer/mouse aim capture from the same-keyboard runtime input and shell UI so player 1 aim comes from movement/current facing.
2. Add a local co-op camera target helper that centers the camera between the local players and use it when rendering `/game`.
3. Update runtime/local-playable tests for no mouse listener, keyboard-only player 1 aim, and shared camera target math.
4. Update canonical gameplay controls/camera docs.
5. Run targeted runtime/local-playable/rendering tests plus lint, typecheck, full tests, and whitespace checks before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed same-keyboard mouse/pointer aim from the runtime input layer and game shell. Player 1 now queues aim from keyboard movement/current facing through the existing host input path, while player 2 keeps explicit IJKL aim.

Added `localCoopCameraTarget` for same-keyboard `/game` rendering and passed it as the render camera target so the camera centers between both local players instead of following only player 1.

Updated runtime/local-playable tests and canonical gameplay controls/camera docs. Validation passed: `bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. Browser DevTools attachment was unavailable from this runtime, but `curl -I http://127.0.0.1:8787/game` returned HTTP 200.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Updated same-keyboard local co-op so the mouse is no longer part of player 1 gameplay and the camera no longer follows a single character. The `/game` runtime now sends a shared local co-op camera target centered between both local players, removes pointer aim capture and the mouse reticle UI, and relies on player 1 movement/current facing for aim while preserving player 2's explicit keyboard aim.

Updated canonical gameplay docs and focused runtime/local-playable tests. Verification passed: `bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. Browser DevTools attachment was unavailable, but the local `/game` route returned HTTP 200.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
