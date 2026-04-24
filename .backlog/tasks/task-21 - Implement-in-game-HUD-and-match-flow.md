---
id: TASK-21
title: Implement in-game HUD and match flow
status: Done
assignee:
  - Codex
created_date: '2026-04-24 20:21'
updated_date: '2026-04-24 22:13'
labels:
  - game
  - hud
  - ux
milestone: m-0
dependencies:
  - TASK-1
  - TASK-4
  - TASK-5
  - TASK-6
  - TASK-7
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8700
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the in-game player interface and match lifecycle controls for the first playable version. This task owns the health, ammo, wave, status, pause, restart, and end-state surfaces that make the local game understandable while keeping implementation details out of player-facing copy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The in-game HUD shows the player information needed for the first playable combat loop, including health, weapon or ammo state, wave or enemy pressure, and match status.
- [x] #2 Pause, resume, restart, failure, and match-end UI states are implemented according to the gameplay docs.
- [x] #3 Player-facing HUD and flow copy uses player language and avoids unnecessary networking or backend terminology.
- [x] #4 The HUD reads from simulation or session state and does not drive authoritative gameplay decisions directly.
- [x] #5 Tests cover HUD state mapping and match-flow UI transitions where practical.
- [x] #6 Lint, typecheck, and tests pass locally or any limitation is recorded in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a narrow HUD view-model module under `app/game/hud/` that maps `SimulationSnapshot` data into player-facing HUD and match-flow state: health, weapon/ammo, wave, score, survival time, enemy pressure, downed-player/failure prompt, paused/lobby/ended overlays, and run results.
2. Add a Vue HUD component under `app/components/game/hud/` that renders the mapped state over the Pixi arena and emits explicit lifecycle actions (`start`, `pause`, `resume`, `restart`, `end`) without making gameplay decisions itself.
3. Integrate the HUD in `app/components/game/runtime/GameRuntimeShell.vue`: keep the renderer/simulation loop intact, wire buttons and Escape to simulation lifecycle APIs, reset input sequence counters on restart, and stop queuing gameplay input while the simulation is not running.
4. Add focused Vitest coverage for HUD state mapping and match-flow transitions using existing simulation APIs. Keep simulation internals untouched for TASK-21.
5. Run required validation: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare`; record any limitation in the task final summary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started TASK-21 discovery in /Users/alex/projects/block-and-horde. Read AGENTS.md, AGENT-SPAWN-NOTES.md, docs/stack.md, docs/gameplay.md, docs/simulation.md, docs/visual-language.md, Backlog workflow overview, task-execution guide, and the TASK-21 record before code edits.

Context brief: closest analogs are the existing sharp-edged lobby/game surfaces in `app/components/lobby/LobbyShell.vue`, the current preview HUD in `app/components/game/runtime/GameRuntimeShell.vue`, and pure mapping tests in `tests/game-rendering.test.ts`. Main risk is that the simulation currently exposes lifecycle APIs and downed-player state but wave/enemy internals may change under TASK-20, so TASK-21 will derive enemy pressure only from existing snapshot arrays and will not edit `app/game/simulation/**` beyond type imports.

Replacement worker picked up TASK-21. Confirmed required docs and Backlog task state. Dirty TASK-20 simulation/wave files are parallel-owned and will stay read-only; TASK-21 work remains limited to HUD mapper/component, runtime-shell integration, HUD tests, and MCP task finalization. Initial targeted `pnpm test tests/game-hud.test.ts` fails because the copy-safety assertion checks internal JSON keys (`lifecycle`) rather than player-facing copy only.

Implemented TASK-21 within owned files only. HUD view-model maps simulation snapshots into player-facing health, weapon/ammo, wave pressure, score/time, player state, and flow panels. Runtime shell wires HUD actions and Escape pause/resume to explicit simulation lifecycle APIs and stops queuing gameplay input while the simulation is not running. Failure presentation is derived from snapshots only; the UI does not decide when gameplay ends. No TASK-21 canonical docs changes were required because the existing gameplay/simulation docs already define the lifecycle contract.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added a HUD state mapper and overlay for health, current weapon/ammo, wave pressure, score, survival time, player status, pause/lobby/failure/end panels, and player-facing lifecycle actions.
- Integrated the HUD into the runtime shell, wiring Pause/Resume/Restart/End and Escape through simulation lifecycle APIs while preventing input commands outside running gameplay.
- Added focused HUD mapping coverage plus runtime-shell source checks for HUD lifecycle wiring. Player-facing copy was checked to avoid networking/backend terminology.

Validation:
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed: 12 files, 58 tests.
- `pnpm validate:cloudflare` passed; Nuxt/Wrangler completed dry-run deploy with build warnings only.

Scope notes:
- No `app/game/simulation/**` changes were made by TASK-21.
- TASK-20 simulation/docs/tests remain parallel-owned and were not edited for this task.
- No TASK-21 doc changes were needed; implementation follows the existing gameplay and simulation docs.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
