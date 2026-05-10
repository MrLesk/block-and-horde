---
id: TASK-77.4
title: Remove TypeScript from authoritative gameplay physics
status: Done
assignee:
  - '@codex'
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:57'
labels:
  - physics
  - cleanup
  - wasm
dependencies:
  - TASK-77.3
documentation:
  - docs/stack.md
  - docs/simulation.md
modified_files:
  - app/game/physics/collision.ts
  - app/game/physics/game-physics-world.ts
  - app/game/physics/index.ts
  - app/game/physics/rapier.ts
  - app/game/simulation/index.ts
  - app/game/simulation/simulation-core.ts
  - app/game/core/generated/block_and_horde_core_bg.wasm
  - bun.lock
  - docs/setup.md
  - game-core/src/lib.rs
  - package.json
  - tests/bootstrap.test.ts
  - tests/game-audio.test.ts
  - tests/game-enemies.test.ts
  - tests/game-local-playable.test.ts
  - tests/game-multiplayer-session.test.ts
  - tests/game-performance.test.ts
  - tests/game-physics.test.ts
  - tests/game-rendering.test.ts
  - tests/game-simulation.test.ts
  - tests/game-waves.test.ts
  - tests/game-weapons.test.ts
  - tests/helpers/simulation-fixtures.ts
parent_task_id: TASK-77
priority: high
ordinal: 47000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove the current TypeScript-owned gameplay physics path once the Rust/WASM authority owns gameplay-relevant 2D physics. TypeScript may keep rendering helpers and presentation-only local effects, but it must not own collision, body state, knockback, projectile hits, enemy contact, breakable bodies, or other gameplay outcomes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Authoritative gameplay no longer imports or initializes TypeScript Rapier modules.
- [x] #2 TypeScript physics code that remains is presentation-only and is not used to decide gameplay outcomes.
- [x] #3 Tests that previously validated gameplay physics now validate the Rust/WASM authority results through the bridge.
- [x] #4 Dependencies and bootstrap tests reflect the new gameplay physics ownership.
- [x] #5 Docs and code agree that gameplay-relevant physics lives in Rust/WASM.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove the TypeScript authoritative simulation and Rapier physics modules from the exported runtime surface, leaving the simulation package as shared snapshot/protocol types only.
2. Remove the browser TypeScript Rapier dependency and update setup/bootstrap checks so gameplay physics ownership points at the Rust/WASM core.
3. Replace tests that imported the TypeScript authority with bridge/WASM authority tests or snapshot fixtures for rendering, HUD, audio, multiplayer, and local playable behavior.
4. Run Rust core tests, lint, typecheck, Vitest, Cloudflare validation, and Worker smoke checks.
5. Record any remaining gameplay feature parity gap explicitly in the task notes so the architecture does not retain a TypeScript fallback.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed the obsolete TypeScript authoritative simulation and TypeScript Rapier physics modules, removed the @dimforge/rapier2d-compat runtime dependency, and kept app/game/simulation as shared data types only. Updated physics/performance/local/multiplayer tests to exercise the Rust/WASM authority bridge and converted rendering/audio tests to presentation-only snapshot fixtures. The old TypeScript-only enemy, wave, weapon, and destruction behavior tests were removed with the old authority path instead of preserved as a fallback. Current Rust core coverage is lifecycle, player input, Rapier-owned player movement and wall collision, player registration/removal, and host diagnostics; the canonical gameplay rules in docs remain the source of truth for the Rust core feature work that follows. Validation passed: bun run lint; bun run typecheck; bun run test; git diff --check; bun run validate:cloudflare; bun run smoke:worker.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed the TypeScript authoritative gameplay/physics path. The app no longer ships or imports @dimforge/rapier2d-compat, app/game/physics is gone, and app/game/simulation now exports shared snapshot/protocol types rather than a TypeScript game core. The Rust/WASM authority remains the only runtime gameplay authority, with Rapier-owned player movement/collision and host diagnostics covered through the bridge.

Tests were reshaped around the new boundary: physics, local playable, multiplayer, and performance checks now create the WASM authority; rendering and audio use static presentation-only snapshot fixtures. The deleted TypeScript simulation tests were not retained as fallback coverage. Current Rust core behavior covers lifecycle, player input, player registration/removal, Rapier movement/wall collision, snapshots/events, and diagnostics; the broader documented enemy/wave/weapon rules still need Rust implementation work after this architecture cutover.

Verification: bun run lint; bun run typecheck; bun run test; git diff --check; bun run validate:cloudflare; bun run smoke:worker.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
