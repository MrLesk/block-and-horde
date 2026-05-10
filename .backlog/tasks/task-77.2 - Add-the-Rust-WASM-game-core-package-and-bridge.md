---
id: TASK-77.2
title: Add the Rust/WASM game core package and bridge
status: Done
assignee:
  - '@codex'
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:41'
labels:
  - runtime
  - wasm
  - physics
dependencies:
  - TASK-77.1
documentation:
  - docs/stack.md
  - docs/simulation.md
modified_files:
  - game-core/Cargo.toml
  - game-core/Cargo.lock
  - game-core/src/lib.rs
  - scripts/build-game-core.mjs
  - app/game/core/generated/block_and_horde_core.js
  - app/game/core/generated/block_and_horde_core.d.ts
  - app/game/core/generated/block_and_horde_core_bg.wasm
  - app/game/core/generated/block_and_horde_core_bg.wasm.d.ts
  - app/game/authority/types.ts
  - app/game/authority/wasm-game-authority.ts
  - app/game/authority/index.ts
  - tests/game-authority-wasm.test.ts
  - tests/bootstrap.test.ts
  - package.json
  - DEVELOPMENT.md
  - .gitignore
  - eslint.config.mjs
  - scripts/smoke-cloudflare-worker.mjs
parent_task_id: TASK-77
priority: high
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add the browser-loadable game core package and TypeScript bridge required for the client authority boundary. The game core must expose a stable browser API for creating a match authority, accepting input commands, advancing fixed ticks, and returning serializable snapshots and events. The bridge must be usable by local offline play and host-side online play without involving Cloudflare gameplay services.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The repository contains a Rust/WASM game core package that builds as part of the local toolchain.
- [x] #2 The game core owns the fixed tick clock and exposes create, start, pause, resume, end, reset, input queue, tick step, snapshot, and event retrieval operations through a browser-safe bridge.
- [x] #3 The game core includes gameplay-relevant 2D physics in Rust/WASM rather than TypeScript Rapier.
- [x] #4 TypeScript callers import a narrow bridge interface instead of importing authoritative simulation internals directly.
- [x] #5 Tests verify the bridge can create a match, apply input, advance ticks, and return snapshots/events in a browser-compatible shape.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a Rust game-core crate under the repository with wasm-bindgen exports for a browser-loadable match authority.
2. Give the Rust authority a first browser-safe contract: create/start/pause/resume/end/reset, queue input, step by elapsed milliseconds, step exact ticks, inspect/snapshot, and drain events.
3. Put gameplay-relevant 2D physics ownership in the Rust crate using Rapier 2D, with an initial physics-backed player/body step that can be validated from JavaScript.
4. Add a narrow TypeScript bridge module under app/game that loads the generated WASM package and exposes typed methods without Vue, Three.js, WebRTC, or Cloudflare coupling.
5. Add build scripts for Rust/WASM generation and tests that verify the bridge can create a match, apply input, advance ticks, and return snapshots/events.
6. Keep existing TypeScript simulation callers intact for this task; routing local/online runtime through the bridge is TASK-77.3.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added the game-core Rust crate with wasm-bindgen exports and Rapier 2D physics ownership for the initial browser authority. Added build tooling that generates app/game/core/generated/*. Added a narrow TypeScript authority bridge under app/game/authority and a Vitest bridge test that loads the generated WASM in Node, creates a match authority, queues input, advances ticks, inspects lifecycle/events, resets, and verifies physics-backed player movement. Fixed the Worker smoke script sender field from seat to playerId so the current signaling validator accepts the smoke create-room message.

Validation passed: bun run build:game-core, cargo test --manifest-path game-core/Cargo.toml, bun run lint, bun run typecheck, bun run test, git diff --check, bun run validate:cloudflare, and bun run smoke:worker. Nuxt/Vite emitted existing sourcemap and chunk-size warnings during production builds, but the commands exited successfully.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added a Rust/WASM game core crate with wasm-bindgen exports and Rapier 2D fixed-step physics ownership.
- Added `bun run build:game-core` plus Rust/WASM toolchain documentation, generated browser WASM artifacts, and Cargo lockfile pinning.
- Added a typed TypeScript authority bridge under `app/game/authority` that loads the generated WASM and exposes create/start/pause/resume/end/reset/input/step/snapshot/inspect/event APIs.
- Added bridge coverage proving JavaScript can create the WASM authority, queue input, advance ticks, observe events, and read physics-backed snapshots.
- Updated bootstrap checks and fixed the Worker smoke create-room sender shape to match the current signaling protocol.

Validation:
- bun run build:game-core
- cargo test --manifest-path game-core/Cargo.toml
- bun run lint
- bun run typecheck
- bun run test
- git diff --check
- bun run validate:cloudflare
- bun run smoke:worker
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
