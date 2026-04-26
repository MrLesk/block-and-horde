---
id: TASK-31
title: Add local player activation and gamepad input
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:08'
updated_date: '2026-04-26 10:13'
labels:
  - runtime
  - controls
  - lobby
  - gamepad
dependencies: []
documentation:
  - docs/gameplay.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/local-playable-match.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Let the local `/game` lobby activate local seats from keyboard or gamepad input and let assigned gamepads control active players without changing host-owned simulation authority.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local `/game` lobby shows local seat state and lets player 2 become active before the match starts by pressing local controls.
- [x] #2 Gamepad input can drive movement, aim, fire, and weapon switching for assigned active local seats through the same runtime input snapshot as keyboard input.
- [x] #3 Starting and restarting the local match use only the currently active local seats, with the shared camera still framing active players.
- [x] #4 Canonical gameplay docs and focused runtime/local-playable tests are updated; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend local runtime input snapshots with gamepad-derived movement, aim, fire, weapon switching, and per-seat activity flags while keeping keyboard mappings canonical.
2. Add local `/game` lobby seat state that activates player 2 from player-2 keyboard controls or gamepad input before the match starts.
3. Reset the local simulation from currently active local seats on lobby activation, start, and restart; keep camera targeting active players.
4. Add focused tests for gamepad input, local seat activation, and active-seat simulation configs.
5. Update canonical gameplay docs and run targeted/full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added local lobby seat state in `/game`: player 1 starts active, player 2 is open during the lobby, and player-2 keyboard/gamepad activity claims player 2 before match start. Joining player 2 resets the lobby simulation from active local seats so the host-owned simulation contains only active players.

Extended the runtime input snapshot with one-shot start requests, input source metadata, gamepad assignment metadata, and gamepad-derived movement/aim/fire/weapon switching. Gamepad 1 maps to player 1 and gamepad 2 maps to player 2; Enter/Space and gamepad Start request local match start.

Updated local gameplay docs and focused tests for active-seat simulation configs, keyboard start, gamepad input, and local lobby activation wiring. Validation passed: `bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. Local `/game` returned HTTP 200.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added local player activation and gamepad input for the same-device `/game` route. The local lobby now keeps player 1 active, shows player 2 as open, and activates player 2 before match start when player-2 keyboard controls or gamepad 2 are used. The local simulation is reset from the currently active local seats on join/restart, so the host-owned simulation only contains active players, and the shared camera continues to frame those players.

Runtime input now polls browser gamepads into the same input snapshot as keyboard input. Gamepad 1 controls player 1, gamepad 2 controls player 2, left stick/D-pad move, right stick aims, south face button fires, shoulder buttons switch weapons, and Start requests local match start. Keyboard Enter/Space also request local match start.

Updated gameplay docs and focused tests. Verification passed: `bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. Local `/game` returned HTTP 200.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
