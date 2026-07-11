---
id: TASK-107.3.1
title: Build the Bevy canvas presentation and browser WASM package
status: Done
assignee: []
created_date: '2026-07-11 10:52'
updated_date: '2026-07-11 11:40'
labels: []
dependencies: []
modified_files:
  - .gitignore
  - DEVELOPMENT.md
  - app/app.vue
  - app/assets/css/main.css
  - app/pages/game.vue
  - app/plugins/presentation.client.ts
  - bun.lock
  - docs/stack.md
  - game-bevy/Cargo.lock
  - game-bevy/Cargo.toml
  - game-bevy/src/presentation/mod.rs
  - game-bevy/src/presentation/browser.rs
  - game-bevy/src/presentation/inbox.rs
  - game-bevy/src/presentation/model.rs
  - game-bevy/src/web/mod.rs
  - package.json
  - scripts/build-game.mjs
  - scripts/smoke-cloudflare-worker.mjs
  - scripts/smoke-game-presentation.mjs
parent_task_id: TASK-107.3
ordinal: 140000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the presentation stub with a Bevy-owned browser canvas that consumes immutable gameplay snapshots and events. Produce the browser-ready WASM package as a build artifact and keep presentation state isolated from authority state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser build emits a loadable JavaScript and WASM package and mounts Bevy into the canonical game canvas
- [x] #2 Presentation reconciles stable visual entities from immutable snapshots and renders gameplay events without access to MatchAuthority
- [x] #3 Camera framing and scene presentation are deterministic and covered by Rust tests
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Add the minimal Bevy 2D browser feature set, implement snapshot/event inbox and presentation systems, export browser lifecycle functions, generate wasm-bindgen artifacts during builds, and verify native plus WASM builds.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented and hardened the persistent Bevy WebGL2 presentation boundary. Nuxt creates #block-and-horde-canvas once at the app root and keeps one singleton presentation runtime. Game routes activate continuous Bevy updates; leaving the game explicitly deactivates update, intake, reconciliation, interpolation, camera, and effect work and switches Winit to reactive low-power mode. Reactivation sends a Winit wake event and restores continuous updates. JS exports expose setPresentationActive(bool) and presentationActive(), and the browser smoke proves active -> inactive -> active on the same WASM instance and canvas.

Immutable StepOutput intake uses a bounded coalescing inbox with eight pending match transitions and 256 ordered deduplicated cosmetic events, including events-only updates. Presentation admits monotonic snapshot sequences, retires prior match IDs, clears run-scoped state on restart, and rejects stale or late old-run frames. Moving entities interpolate at 20 Hz over 50 ms; spawn, destruction, and corrections beyond three world units apply immediately. Explicit entity, motion, effect, and camera revisions keep unchanged systems idle.

The wasm-bindgen package remains ignored and self-validating, with a build guard below Cloudflare's 25 MiB per-file ceiling. Playwright uses PLAYWRIGHT_CHROMIUM_EXECUTABLE or its platform-aware executablePath() and reports the clean-machine install command when Chromium is absent.

Validation: complete validate:full passed, including lint, strict typecheck, native all-target check, 112 Rust tests, 4 application tests, optimized WASM build/package instantiation and size guard, real Chromium presentation lifecycle smoke, Cloudflare build/config/dry-run, local Worker smoke, Rust formatting, and diff whitespace checks.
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
