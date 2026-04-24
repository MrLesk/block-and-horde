---
id: TASK-8
title: Add gameplay physics and destruction
status: Done
assignee:
  - Worker TASK-8
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 21:23'
labels:
  - game
  - physics
  - rapier
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-5
  - TASK-6
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Integrate Rapier 2D into the authoritative simulation for gameplay-relevant collisions, knockback, breakables, barrels, and dynamic debris. The host browser remains the authority for physics outcomes; clients may later add cosmetic-only effects that do not affect gameplay.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Rapier 2D WASM is loaded through the game runtime without breaking server-side rendering or Nuxt build behavior.
- [x] #2 The authoritative simulation uses fixed-step physics for player, enemy, projectile, wall, breakable, barrel, and debris interactions defined by the gameplay docs.
- [x] #3 Explosions and knockback produce gameplay state that can be rendered and serialized consistently by the host.
- [x] #4 Breakable objects can transition from intact to broken state with any gameplay-relevant debris represented in simulation state.
- [x] #5 Purely cosmetic particles or debris are explicitly separated from gameplay-relevant physics state.
- [x] #6 Tests cover collision categories, knockback/explosion effects, breakable transitions, and fixed-step integration behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add an `app/game/physics/` module that lazy-loads `@dimforge/rapier2d-compat`, initializes WASM asynchronously, defines canonical collision groups, and builds a fixed-step zero-gravity Rapier world without top-level browser-only side effects.
2. Update `app/game/simulation/` so `createGameSimulation` initializes physics asynchronously, registers players/enemies/projectiles/walls/crates/barrels/debris into Rapier, steps physics at the existing 60 Hz fixed tick, and syncs authoritative simulation state from physics bodies.
3. Add gameplay destruction behavior at the data layer only: projectile collisions damage relevant targets, explosions apply damage and knockback, crates transition to destroyed with gameplay-relevant debris state, and destroyed barrels trigger chain explosions.
4. Keep cosmetic effects out of simulation state and document that renderer-owned particles/debris are separate from gameplay-relevant physics debris.
5. Add focused `tests/game-physics*.test.ts` coverage for Rapier loading, collision groups, fixed-step physics integration, explosion/knockback, breakable transitions, and barrel chain reactions, then run lint, typecheck, test, and Cloudflare validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Rapier-backed fixed-step gameplay physics in the simulation layer with async WASM loading through app/game/physics, collision groups, projectile collision damage, explosion knockback, breakable destruction, barrel chain reactions, and gameplay-relevant debris state. Validation run: pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare all passed. Parallel TASK-7/TASK-10 work was left in place and not committed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented gameplay physics and destruction for the authoritative simulation.

Summary:
- Added lazy Rapier 2D WASM loading and a fixed-step zero-gravity physics world under `app/game/physics/` with explicit collision groups.
- Integrated physics registration/stepping into `app/game/simulation/` for players, enemies, projectiles, walls, crates, barrels, and gameplay-relevant debris.
- Added explosion damage, knockback state, breakable destruction, crate debris spawning, and barrel chain reaction behavior as serializable simulation state/events.
- Documented the physics/destruction boundary in `docs/simulation.md`, including the separation between gameplay debris and renderer-owned cosmetic effects.
- Added focused physics tests covering Rapier loading, collision categories, fixed-step collision behavior, explosion/knockback, breakable debris, and barrel chains.

Validation:
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm validate:cloudflare`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
