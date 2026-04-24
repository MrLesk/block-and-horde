---
id: TASK-6
title: Implement the authoritative simulation core
status: Done
assignee:
  - Worker TASK-6
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 21:12'
labels:
  - game
  - simulation
  - testing
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
  - TASK-5
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the fixed-tick simulation kernel and data contracts that the host browser will run authoritatively. This task should establish the simulation clock, command queue, entity registry, state snapshots, and lifecycle APIs without implementing the full combat loop, enemy wave design, or production physics behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A fixed-tick simulation loop updates canonical game state without depending on render frame timing.
- [x] #2 The simulation exposes data contracts for players, enemies, arena objects, projectiles, pickups, match lifecycle, input commands, snapshots, and gameplay events without binding those contracts to Pixi display objects.
- [x] #3 The simulation accepts player input commands as data and produces updated state suitable for rendering, physics integration, and network snapshotting.
- [x] #4 The simulation can be initialized, stepped, paused, resumed, reset, and inspected through explicit APIs.
- [x] #5 Repeatable unit tests cover tick progression, command application, entity registration or removal, lifecycle transitions, and snapshot generation.
- [x] #6 The implementation does not introduce WebRTC, signaling, Cloudflare Worker, lobby UI, full weapon behavior, full enemy waves, or production destruction behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context classification: L2 simulation foundation. Existing runtime code under app/game/runtime owns shell/input lifecycle only; no app/game/simulation module exists yet. The canonical docs require host-owned fixed-tick gameplay state, state separate from Pixi objects, no Worker simulation, and no WebRTC/signaling/lobby/full combat/physics scope.

Implementation plan:
1. Add app/game/simulation as a pure TypeScript module with data-only contracts for players, enemies, arena objects, projectiles, pickups, match lifecycle, input commands, snapshots, and gameplay events.
2. Implement a deterministic SimulationCore API that can initialize/reset state, enqueue/apply input commands, step by elapsed milliseconds at a fixed tick rate, step exact ticks for tests/host loops, pause/resume without advancing gameplay, inspect current state, generate snapshots, and register/remove entities.
3. Keep behavior intentionally minimal: command application updates alive player movement/aim/fire intent and tick metadata; entity registration/removal and lifecycle transitions emit simple data events. Do not add Pixi, Rapier, WebRTC, signaling, Cloudflare Worker code, lobby UI, full weapon behavior, full enemy waves, or production destruction.
4. Add docs/simulation.md documenting the current simulation boundary and API responsibilities without changing stack decisions.
5. Add focused Vitest coverage in tests/game-simulation.test.ts for fixed-tick progression independent of render frame chunks, command application, entity registration/removal, pause/resume/reset/lifecycle transitions, and snapshot generation.
6. Run pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare (or pnpm validate if needed), then check only satisfied acceptance criteria/DoD and set TASK-6 Done with a final summary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started TASK-6 as Worker TASK-6. Required AGENTS, spawn notes, stack/gameplay/setup docs, Backlog overview, execution guide, finalization guide, and task details were read before implementation.

Context brief: app/game/simulation is new; closest local patterns are pure TS runtime modules under app/game/runtime and focused Vitest tests under tests/game-runtime.test.ts. Main risks are accidentally implementing future combat/physics/network scope or coupling simulation contracts to renderer/runtime shell state, so this task will keep the core data-only and behavior minimal.

Implementation completed within TASK-6 ownership: added app/game/simulation pure TypeScript contracts/core, tests/game-simulation.test.ts, and docs/simulation.md. Validation passed: `pnpm vitest run tests/game-simulation.test.ts`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare`. The Cloudflare build still emits the existing non-fatal Nuxt/Tailwind sourcemap warnings and exits 0. Observed unrelated parallel modification to `.backlog/tasks/task-10 - Add-Cloudflare-room-signaling.md`; left untouched.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added a pure TypeScript authoritative simulation core under app/game/simulation with fixed 60 Hz tick progression, command queuing/application, entity registration/removal, lifecycle APIs, inspection, and serializable snapshots.
- Added data contracts for players, enemies, arena objects, projectiles, pickups, match lifecycle, player input commands, snapshots, and gameplay events without Pixi/runtime object coupling.
- Documented the canonical simulation boundary in docs/simulation.md and kept scope out of WebRTC, signaling, Cloudflare Worker logic, lobby UI, Rapier physics, full weapon behavior, full enemy waves, and production destruction.
- Added repeatable Vitest coverage for fixed tick progression, command application, entity registry changes, lifecycle transitions, reset, and snapshot generation.

Validation:
- `pnpm vitest run tests/game-simulation.test.ts` passed.
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed.
- `pnpm validate:cloudflare` passed with the existing non-fatal Nuxt/Tailwind sourcemap warnings.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
