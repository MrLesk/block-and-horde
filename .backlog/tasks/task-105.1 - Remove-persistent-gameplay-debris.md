---
id: TASK-105.1
title: Remove persistent gameplay debris
status: Done
assignee:
  - Codex
created_date: '2026-06-02 18:09'
updated_date: '2026-06-02 18:20'
labels:
  - gameplay
  - bevy
  - arena
dependencies: []
documentation:
  - docs/simulation.md
  - docs/gameplay.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
modified_files:
  - docs/simulation.md
  - docs/gameplay.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - app/game/simulation/types.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/rendering/render-frame.ts
  - app/game/hud/hud-state.ts
  - app/components/game/runtime/online-guest-prediction.ts
  - tests/helpers/simulation-fixtures.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
  - tests/game-runtime.test.ts
  - tests/game-hud.test.ts
  - game-bevy/src/lib.rs
parent_task_id: TASK-105
priority: high
ordinal: 118000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove debris as an authoritative gameplay arena object. Crate destruction should still produce the appropriate pickup and visual feedback, but no persistent debris bodies should be created, serialized, collided with, budgeted, or documented as gameplay state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Crate destruction produces a pickup and breakable-destroyed feedback without registering debris arena objects.
- [x] #2 Simulation types, health metrics, budgets, diagnostics, and docs no longer include gameplay debris concepts.
- [x] #3 Projectiles, explosions, player movement, and enemy movement do not treat debris as a gameplay collision or damage target.
- [x] #4 Renderer code no longer expects debris arena objects for z-index, shadows, rotation, or arena-object asset mapping.
- [x] #5 Relevant unit tests and Bevy WASM tests assert the no-persistent-debris behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan:
1. Remove debris spawning from game-bevy crate destruction and explosion handling so crates only create their pickup and destruction/explosion feedback.
2. Remove debris-specific constants, budget counts, health issue kinds, metrics, TypeScript adapter calculations, and prediction fixture fields.
3. Update renderer arena-object handling so debris is not a SimulationArenaObjectKind and breakable destruction uses deterministic visual burst feedback without reading spawned debris objects.
4. Update canonical docs to state that crates drop pickups and visual break feedback only; gameplay debris is not serialized, budgeted, collided with, or used for enemy/projectile damage.
5. Update tests that currently register, count, or expect debris to assert the new no-persistent-debris behavior, then run targeted Bevy/TS validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the no-persistent-debris contract. Crate destruction now spawns only the loot pickup and returns no spawned arena-object ids. Debris was removed from TypeScript simulation kinds, health metrics, budgets, HUD issue copy, Bevy snapshot mapping, renderer arena-object logic, and the runtime asset manifest. Break/explosion visual feedback now uses `spark-burst` effects backed by the hit-spark asset instead of a debris asset. Verification passed: `bun run build:game-bevy`, `bun run check:game-bevy`, `bun run test:game-bevy`, targeted Vitest for Bevy adapter/WASM/rendering/runtime/HUD, `bun run typecheck`, `bun run lint`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed persistent gameplay debris from the authoritative game model and docs.

Summary:
- Removed crate debris spawning and debris pressure plumbing from the Bevy runtime; crates now drop one pickup and report no spawned arena-object ids.
- Removed debris from TypeScript simulation kinds, health metrics, budgets, HUD issue copy, Bevy snapshot mapping, renderer arena-object handling, and the runtime asset manifest.
- Replaced debris-backed render feedback with `spark-burst` effects using the existing hit-spark asset.
- Updated canonical docs and tests to describe and assert crate pickup drops plus presentation-only break feedback.

Verification:
- `bun run build:game-bevy`
- `bun run check:game-bevy`
- `bun run test:game-bevy`
- `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-bevy-wasm.test.ts tests/game-rendering.test.ts tests/game-runtime.test.ts tests/game-hud.test.ts`
- `bunx vitest run tests/game-rendering.test.ts tests/game-bevy-adapter.test.ts tests/game-bevy-wasm.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run format:check`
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
