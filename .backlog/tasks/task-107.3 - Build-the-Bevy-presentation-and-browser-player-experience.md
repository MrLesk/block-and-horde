---
id: TASK-107.3
title: Build the Bevy presentation and browser player experience
status: Done
assignee: []
created_date: '2026-07-10 22:50'
updated_date: '2026-07-11 13:03'
labels: []
dependencies: []
modified_files:
  - app/app.vue
  - app/pages/game.vue
  - app/composables/useLocalGame.ts
  - app/components/game/ArenaHud.vue
  - app/components/game/LocalReadyRoom.vue
  - app/components/game/TouchControls.vue
  - app/game/runtime/browser.ts
  - app/game/runtime/local-match.ts
  - game-bevy/src/presentation/browser.rs
  - game-bevy/src/presentation/model.rs
  - game-bevy/src/web/mod.rs
  - docs/gameplay.md
  - docs/stack.md
  - docs/visual-language.md
  - scripts/smoke-game-presentation.mjs
  - tests/local-runtime.test.ts
  - tests/player-experience.test.ts
parent_task_id: TASK-107
ordinal: 132000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the Bevy-owned canvas presentation and the Nuxt/Vue home, ready room, lobbies, arena, pause, results, room-ended, and unsupported-network views. Wire keyboard, mouse, touch, and up to sixteen gamepads through the authority bridge and retain the approved industrial visual language.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local play supports one through sixteen fighters with camera framing, compact HUD, controls, pause, results, and restart
- [x] #2 Bevy presentation consumes immutable snapshots and events and never mutates authoritative simulation state
- [x] #3 All required views use player-facing copy and work on desktop and touch layouts
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Deliver the browser player experience as four validated slices: the Bevy canvas and WASM package, the local multi-input authority loop, the HUD and lifecycle views, then rendered integration validation.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered the complete Bevy-owned browser presentation and local player experience. One persistent singleton canvas consumes immutable snapshots and events, interpolates the scene, frames the selected local fighters, renders effects, and sleeps outside game routes. The Nuxt experience now includes the local ready room, one-through-sixteen fighter claiming and reconnect states, keyboard/mouse, gamepad, and touch controls, compact all-fighter HUD, pause, natural failure and results, same-authority Fight Again, ready-room return, room-ended and unsupported-network outcomes, and host/invite lobby surfaces. Canonical gameplay, stack, and visual-language documents record the shipped controls and ownership boundaries. Final integration passed lint, strict typecheck, all-target Rust check, 113 Rust tests, 21 application tests, optimized WASM packaging and size guard, real desktop and touch Chromium validation, Cloudflare production build/config/dry-run, Worker smoke, formatting, and diff checks. Independent review found no remaining issues.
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
