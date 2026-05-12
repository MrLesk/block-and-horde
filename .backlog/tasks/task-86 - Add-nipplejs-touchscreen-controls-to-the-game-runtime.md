---
id: TASK-86
title: Add nipplejs touchscreen controls to the game runtime
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:50'
updated_date: '2026-05-12 19:51'
labels:
  - mobile
  - input
  - gameplay
  - tests
dependencies: []
documentation:
  - docs/stack.md
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - package.json
  - bun.lock
  - app/game/runtime
  - app/components/game/runtime
  - tests/game-runtime.test.ts
  - tests/game-input.test.ts
  - docs/gameplay.md
  - docs/stack.md
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add touchscreen controls for phones, tablets, and touch-capable browsers using nipplejs as an independent input feature. This is not part of the PixiJS 2D renderer pivot and must not depend on a renderer migration. The controls must feed the existing local runtime input contract instead of creating a separate mobile gameplay path. The player should think in plain actions: move, aim, shoot, switch/use weapon where applicable. Do not expose implementation language such as WebRTC, input packets, authority, or joystick internals in player-facing copy. Keep local, LAN, and online rooms on the same runtime/input path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 package.json and bun.lock include nipplejs only for touchscreen virtual controls, with no custom joystick implementation replacing it.
- [ ] #2 Touch-capable game views show nipplejs movement and aiming controls at appropriate times without interfering with keyboard, mouse, or gamepad controls on non-touch devices.
- [ ] #3 nipplejs movement and aiming output maps into the same runtime input state and command sequencing used by existing local controls.
- [ ] #4 Touch controls support expected gameplay actions for moving, aiming/firing, and any currently committed weapon/use controls needed to play a run on a touchscreen device.
- [ ] #5 Player-facing labels or helper text use player-native terms and avoid networking, authority, protocol, or implementation terminology.
- [ ] #6 Automated tests cover touch-device detection boundaries, input mapping from nipplejs events into runtime input state, cleanup on unmount, and coexistence with keyboard/mouse/gamepad paths.
- [ ] #7 This task verifies its own work in browser with a mobile/touch viewport smoke on the playable game route, and records screenshot or equivalent evidence plus console/runtime findings before completion.
- [ ] #8 Validation includes focused input/runtime tests, lint, typecheck, full unit tests, and git diff whitespace checks, with any limitation recorded in the task notes.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read current runtime input modules, local/online runtime shells, and tests for keyboard, mouse, and gamepad input.
2. Add nipplejs as a touchscreen virtual-control dependency without tying the task to any renderer migration.
3. Mount nipplejs only on touch-capable game views and map movement/aim output into the existing runtime input state and command sequencing.
4. Add cleanup and coexistence behavior so touch controls do not interfere with keyboard, mouse, or gamepad controls.
5. Add focused input/runtime tests.
6. Verify the task in browser using a mobile/touch viewport on the playable game route, capture evidence, inspect console/runtime output, then run full validation.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
