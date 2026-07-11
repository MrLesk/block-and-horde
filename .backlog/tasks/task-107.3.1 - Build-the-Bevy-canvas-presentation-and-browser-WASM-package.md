---
id: TASK-107.3.1
title: Build the Bevy canvas presentation and browser WASM package
status: Done
assignee: []
created_date: '2026-07-11 10:52'
updated_date: '2026-07-11 11:06'
labels: []
dependencies: []
modified_files:
  - .gitignore
  - DEVELOPMENT.md
  - docs/stack.md
  - game-bevy/Cargo.lock
  - game-bevy/Cargo.toml
  - game-bevy/src/presentation/mod.rs
  - game-bevy/src/presentation/browser.rs
  - game-bevy/src/presentation/model.rs
  - game-bevy/src/web/mod.rs
  - package.json
  - scripts/build-game.mjs
  - scripts/smoke-cloudflare-worker.mjs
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
Implemented the Bevy-owned WebGL2 canvas presentation boundary. Immutable StepOutput data now reconciles stable presentation entities, one-shot event effects, and focus-aware deterministic camera framing without authority access. Browser exports mount #block-and-horde-canvas, accept strict snapshots/events and focus IDs, and wasm-bindgen generates an ignored, self-validated JavaScript/WASM package. The 17 MiB release WASM is served and content-type checked by the Cloudflare smoke test.

Validation: lint, typecheck, native all-target check, 105 Rust tests, 4 application tests, WASM target check, optimized WASM build/package instantiation, formatting/diff check, Cloudflare build, and local Worker smoke all passed.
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
