---
id: TASK-99.2
title: Expose Bevy gameplay slice through browser WASM bridge
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:13'
updated_date: '2026-05-31 15:19'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - 'https://bevyengine.org/'
  - 'https://docs.rs/crate/lightyear/latest'
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/stack.md
  - docs/simulation.md
modified_files:
  - DEVELOPMENT.md
  - docs/bevy-lightyear-runtime.md
  - eslint.config.mjs
  - package.json
  - game-bevy/Cargo.toml
  - game-bevy/Cargo.lock
  - game-bevy/src/lib.rs
  - scripts/build-game-bevy.mjs
  - app/game/bevy-core/index.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.d.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm.d.ts
  - tests/bootstrap.test.ts
  - tests/game-bevy-wasm.test.ts
parent_task_id: TASK-99
priority: high
ordinal: 69000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the Bevy gameplay slice loadable from the browser client so the migration can move from a Rust-only prototype toward production match play. The bridge should preserve the current host-browser authority model and give TypeScript an explicit API for creating the Bevy gameplay app, registering players and zombies, queuing player input, stepping fixed ticks, and reading snapshots.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Bevy gameplay crate produces a browser-loadable WASM package without replacing the current production match runtime.
- [x] #2 TypeScript can import the generated Bevy bridge from a stable generated path that is separate from the existing game-core bridge.
- [x] #3 The browser bridge exposes enough gameplay operations to drive player movement, zombie movement, firing, and projectile travel from TypeScript tests or a local harness.
- [x] #4 Repository scripts document and run the Bevy WASM build and keep the existing game-core build working.
- [x] #5 Focused validation proves the Bevy bridge builds and that existing lint, typecheck, unit tests, and formatting checks still pass.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `game-bevy` as a `cdylib` + `rlib` crate with `wasm-bindgen`, `serde`, and `serde-wasm-bindgen`, following the existing `game-core` bridge style.
2. Add a `BevyGameplaySimulation` WASM class that owns a headless Bevy `App`, exposes player/zombie registration, input queuing, fixed-tick stepping, and JSON-compatible snapshots.
3. Add `scripts/build-game-bevy.mjs` to generate `app/game/bevy-core/generated/block_and_horde_bevy.*` with `wasm-bindgen --target web` while leaving `app/game/core/generated` untouched.
4. Add a small TypeScript wrapper in `app/game/bevy-core` that loads the generated WASM in browser and Node test environments.
5. Add a Vitest bridge test that imports the Bevy WASM wrapper, drives guest player movement, zombie pursuit, firing, and projectile travel, and proves the bridge works from TypeScript.
6. Update package scripts and development docs so the Bevy WASM build is documented and included in validation without replacing production match play.
7. Run focused Bevy Rust/TS checks, existing lint/typecheck/tests/format, then finalize and commit only this task's files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation passed: `bun run build:game-bevy`, `bunx vitest run tests/game-bevy-wasm.test.ts`, `bun run check:game-bevy`, `bun run test:game-bevy`, `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build:game-core`, and `bun run format:check`. The generated Bevy WASM is currently about 9.3 MB; size trimming remains future migration work when the runtime surface is closer to production.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Exposed the Bevy gameplay slice through a browser-loadable `wasm-bindgen` bridge. `game-bevy` now builds as both `cdylib` and `rlib`, exports `BevyGameplaySimulation`, and supports registering players and zombies, queuing player input, stepping fixed ticks, and reading snapshots from JavaScript.

Added `scripts/build-game-bevy.mjs`, generated `app/game/bevy-core/generated/block_and_horde_bevy.*`, and added a TypeScript wrapper under `app/game/bevy-core`. The new Vitest bridge test drives the WASM module from TypeScript and verifies guest player movement, zombie pursuit, firing, and projectile travel. Existing production match play still uses the current runtime.

Updated package scripts, development docs, ESLint ignores, and bootstrap tests so the Bevy WASM build is a first-class validation path beside the existing game-core build.

Validation passed: `bun run build:game-bevy`, `bunx vitest run tests/game-bevy-wasm.test.ts`, `bun run check:game-bevy`, `bun run test:game-bevy`, `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build:game-core`, and `bun run format:check`.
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
