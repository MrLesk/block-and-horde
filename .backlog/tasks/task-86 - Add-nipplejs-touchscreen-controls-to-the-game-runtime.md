---
id: TASK-86
title: Add nipplejs touchscreen controls to the game runtime
status: In Progress
assignee:
  - '@Codex'
created_date: '2026-05-12 19:50'
updated_date: '2026-05-12 21:18'
labels:
  - mobile
  - input
  - gameplay
  - tests
dependencies: []
references:
  - docs/design/pixi-2d-pivot/mockups/mockup-mobile-arena.png
documentation:
  - docs/stack.md
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/design/pixi-2d-pivot/README.md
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
- [ ] #6 Touch-control layout keeps persistent mobile chrome minimal and preserves overhead player labels as the primary place for per-player information.
- [ ] #7 Mobile weapon selection uses compact next-weapon and previous-weapon controls near the shoot control, with only the current weapon and ammo shown near the crosshair instead of a wide weapon strip.
- [ ] #8 Mobile overhead labels distinguish focused and nearby P1-P16 same-computer fighters from remote online players while preserving the next/previous weapon controls.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read current runtime input modules, local/online runtime shells, and tests for keyboard, mouse, and gamepad input.
2. Add nipplejs as a touchscreen virtual-control dependency without tying the task to any renderer migration.
3. Mount nipplejs only on touch-capable game views and map movement/aim output into the existing runtime input state and command sequencing.
4. Add cleanup and coexistence behavior so touch controls do not interfere with keyboard, mouse, or gamepad controls.
5. Add focused input/runtime tests.
6. Verify the task in browser using a mobile/touch viewport on the playable game route, then complete the project and task-specific DoD.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. The mobile input contract is defined by this task's acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md; generated image text must not override written requirements.

Supervisor spawned a dedicated worker for this task. Worker owns nipplejs touchscreen input/runtime integration, package dependency updates, focused input/runtime tests, docs touched by TASK-86, and mobile browser evidence. Worker must not commit.

Worker B started implementation. Scope remains the existing TASK-86 plan: add nipplejs touch controls through the shared runtime input path, preserve existing controls, add focused tests, and avoid renderer migration work.

First worker spawn was stopped before an approved implementation plan. Any pre-plan implementation edits were not accepted; supervisor stashed implementation file changes under `aborted-preplan-subagent-implementation-edits` and reset this task for plan-first execution. Future worker must return a plan for supervisor approval before editing.

Restarting TASK-86 with a plan-first worker. Worker is instructed to inspect and return an implementation plan only; no file edits, package installs, or Backlog edits are approved until supervisor reviews and records the plan.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
- [ ] #6 Focused input/runtime tests cover touch-device detection boundaries, input mapping from nipplejs events into runtime input state, cleanup on unmount, and coexistence with keyboard/mouse/gamepad paths.
- [ ] #7 Mobile/touch viewport browser smoke verifies the playable game route, with screenshot or equivalent evidence plus console/runtime findings recorded.
- [ ] #8 Whitespace/diff check passes or limitation documented.
- [ ] #9 Mobile/touch browser smoke records screenshot evidence that touch controls, minimal HUD chrome, and overhead player information coexist without blocking play.
- [ ] #10 Mobile/touch browser smoke verifies next/previous weapon controls, current-weapon display near the shoot control, and no persistent weapon strip.
- [ ] #11 Mobile/touch verification includes same-computer P-seat overhead markers, remote online labels, next/previous weapon controls, and current-weapon display in the same smoke evidence.
<!-- DOD:END -->
