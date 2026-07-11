---
id: TASK-107.3.4
title: Integrate and validate the complete local player experience
status: Done
assignee: []
created_date: '2026-07-11 10:53'
updated_date: '2026-07-11 13:03'
labels: []
dependencies: []
modified_files:
  - app/components/game/ArenaHud.vue
  - app/game/runtime/contracts.ts
  - docs/stack.md
  - game-bevy/src/presentation/browser.rs
  - game-bevy/src/presentation/model.rs
  - game-bevy/src/presentation/mod.rs
  - game-bevy/src/web/mod.rs
  - scripts/build-game.mjs
  - scripts/smoke-game-presentation.mjs
parent_task_id: TASK-107.3
ordinal: 143000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Exercise the completed browser experience end to end, repair visual or interaction defects, and prove the local one-through-sixteen-player path with automated and rendered-browser validation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Solo local play reaches active combat, pause, failure, results, and restart in the rendered application
- [x] #2 Sixteen local input slots can be claimed and remain represented in camera and HUD state
- [x] #3 Lint, typecheck, Rust tests, application tests, production build, and rendered desktop and touch smoke tests pass
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Audit the shipped local browser slice against the canonical local-player contract, exercise the exact singleton WASM runtime in rendered desktop and touch sessions, repair defects with focused tests, then run the complete Rust, Nuxt, WASM, Cloudflare, Worker, formatting, and diff validation gate.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the local player-experience integration gate. The rendered Chromium smoke now proves natural solo failure, pause/resume, same-authority Fight Again, ready-room and home returns; sixteen claimed fighters through disconnect/reconnect with all sixteen focused and presented by Bevy and retained in the scrollable HUD; keyboard/mouse, gamepad, and real touch movement, aim, fire, equipment switching, and pause; persistent singleton canvas activation across routes; host, invite, room-ended, and exact unsupported-network views; desktop and mobile layout; and clean console state. Added read-only presentation diagnostics for focus, entity, and camera validation, numeric authoritative HUD diagnostics, complete health/revive progressbar accessibility, and a sixteen-fighter camera-model test. Full validation passed: lint, strict typecheck, all-target Rust check, 113 Rust tests, 21 app tests, optimized 17,779,961-byte WASM build and size guard, desktop/touch presentation smoke, Cloudflare production build/config validation/dry-run, Worker smoke, Rust formatting, and diff checks. Independent final review approved with no remaining findings.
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
