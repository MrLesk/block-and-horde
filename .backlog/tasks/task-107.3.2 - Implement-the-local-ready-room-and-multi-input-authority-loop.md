---
id: TASK-107.3.2
title: Implement the local ready room and multi-input authority loop
status: Done
assignee: []
created_date: '2026-07-11 10:52'
updated_date: '2026-07-11 12:09'
labels: []
dependencies: []
modified_files:
  - app/game/runtime/contracts.ts
  - app/game/runtime/browser.ts
  - app/game/runtime/local-roster.ts
  - app/game/runtime/input.ts
  - app/game/runtime/local-match.ts
  - app/composables/useLocalGame.ts
  - app/components/game/LocalReadyRoom.vue
  - app/components/game/TouchControls.vue
  - app/pages/game.vue
  - app/plugins/presentation.client.ts
  - docs/gameplay.md
  - docs/stack.md
  - scripts/smoke-game-presentation.mjs
  - tests/local-runtime.test.ts
parent_task_id: TASK-107.3
ordinal: 141000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the Nuxt browser runtime that loads the WASM authority, claims one through sixteen local fighters, captures keyboard, mouse, touch, and gamepad input, and drives the fixed-tick local match through the same authority bridge used online.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A ready room supports one keyboard/touch fighter and up to fifteen additional claimed gamepads
- [x] #2 The browser advances authority at 60 fixed ticks per second and publishes every immutable output to presentation
- [x] #3 Input sequences, aim, movement, fire, and weapon switching work for keyboard, mouse, touch, and gamepad controls
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented the shared browser WASM runtime, one-to-sixteen-fighter local ready room, keyboard/mouse/touch/gamepad input capture, bounded 60 Hz authority loop, lifecycle-safe immutable output forwarding, canonical controls documentation, and real 16-fighter Chromium validation. Spec and quality reviews approved the final implementation. Full validation passes: lint, typecheck, 112 Rust tests, 15 app tests, WASM presentation smoke, Cloudflare dry-run and Worker smoke, formatting, and diff checks.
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
