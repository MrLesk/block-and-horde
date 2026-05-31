---
id: TASK-96
title: Fix online guest input mapping
status: Done
assignee: []
created_date: '2026-05-31 13:52'
updated_date: '2026-05-31 16:02'
labels:
  - multiplayer
  - input
  - bug
dependencies: []
modified_files:
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/components/game/runtime/online-guest-input.ts
  - app/pages/invite/[roomCode].vue
  - docs/protocol.md
  - tests/game-runtime.test.ts
priority: high
ordinal: 64000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Online guests should control their selected lobby input consistently in-game. A keyboard-selected guest should not receive mouse aiming unless that input was chosen, mouse-selected guests should use mouse movement/aim/fire consistently, and directional keyboard controls should rotate/fire using their own movement/firing model instead of being mixed with another device.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Online guest input sent to the host is derived from the guest's selected lobby control kind.
- [x] #2 WASD-selected guests use WASD movement and left-shift firing without mouse aim overriding keyboard intent.
- [x] #3 Mouse-selected guests use mouse movement, aim, and fire without unrelated keyboard movement overriding them.
- [x] #4 Guest aim falls back to movement direction when the selected input has no separate aim direction, so the player rotates with keyboard movement.
- [x] #5 Tests cover guest input mapping by selected control kind.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Online guest runtime input now uses the exact input device chosen in the lobby. The guest page passes the selected device id into the running match shell, and the input command builder reads only that device, so keyboard guests do not inherit mouse aim and mouse guests do not inherit keyboard movement. Keyboard-only aim falls back to movement direction, and the protocol docs now state that guest input ignores other local devices. Added regression coverage for WASD, mouse, pointer aim/movement, and specific gamepad selection.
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
