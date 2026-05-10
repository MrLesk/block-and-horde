---
id: TASK-81
title: Show local control type on joined lobby players
status: Done
assignee: []
created_date: '2026-05-10 16:12'
updated_date: '2026-05-10 16:16'
labels:
  - lobby
  - ui
dependencies: []
documentation:
  - docs/gameplay.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - app/game/multiplayer/room.ts
  - app/pages/lobby/host.vue
  - docs/gameplay.md
  - tests/game-multiplayer-room.test.ts
priority: medium
ordinal: 51000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make claimed local player cards in the host lobby consistently show which local control setup joined, so players can tell whether a slot came from WASD, arrows, mouse, or joystick/gamepad input.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local player cards in the host lobby show a player-facing control type after joining.
- [x] #2 WASD, arrows, mouse, and joystick/gamepad joins each produce the correct visible local control label.
- [x] #3 The lobby roster still hides the matching unclaimed control card when that specific local setup is already active.
- [x] #4 Tests cover the local control labels in the room snapshot or lobby surface.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add an explicit local control kind to host-local lobby player state.
2. Map runtime input devices to control kinds when the host lobby claims local players.
3. Render active player details and unclaimed control cards from control kind instead of player id order.
4. Cover the room snapshot labels with targeted tests and validate lint/typecheck/Vitest.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented controlKind for host-local lobby players so active tiles show WASD + L Shift, Arrows + R Shift, Mouse + Space, or Joystick. The lobby control cards now hide WASD/arrows/mouse based on the actual claimed control kind, not the assigned player id. Full bun run test is currently blocked by unrelated uncommitted Rust changes in game-core/src/lib.rs; targeted Vitest, full Vitest, lint, and typecheck pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a controlKind field for host-local lobby players and mapped runtime input devices to player-facing control setup labels. Active local player tiles now show WASD + L Shift, Arrows + R Shift, Mouse + Space, or Joystick consistently, regardless of the player slot number assigned by join order.

Updated the lobby card filtering to hide single-device cards based on claimed control kind instead of player id, and documented that active local tiles show the control setup that claimed them. Added room orchestration coverage for all local control labels.

Validation: targeted multiplayer room test passed, public+room lobby tests passed, lint passed, typecheck passed, and full Vitest passed. Full bun run test is blocked by unrelated uncommitted Rust game-core changes that currently fail cargo test.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
