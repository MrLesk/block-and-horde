---
id: TASK-9
title: Integrate the first playable combat loop
status: Done
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 22:35'
labels:
  - game
  - vertical-slice
  - gameplay
milestone: MVP foundation
dependencies:
  - TASK-19
  - TASK-20
  - TASK-21
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Assemble the local playable version of Block & Horde from the completed runtime, simulation, renderer, physics, player-combat, enemy-wave, and HUD pieces. This task owns final single-browser integration and verification for the first playable local arena before networking is layered on.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A player can start a local match from the game route and control their character in a playable arena.
- [x] #2 Player controls, weapons, enemies, waves, pickups, breakables, barrels, knockback, explosions, HUD, pause, failure, and restart states work together in one local playable flow.
- [x] #3 The local combat loop remains host-authoritative in structure even when only one browser is running.
- [x] #4 The integrated game follows the canonical gameplay, visual, physics, and HUD documentation produced by its dependency tasks.
- [x] #5 Automated tests cover integration-level combat outcomes that are not already covered by lower-level tasks.
- [x] #6 Browser verification confirms the local game is playable without console errors, and lint, typecheck, and tests pass locally or limitations are recorded in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, docs/stack.md, docs/gameplay.md, docs/simulation.md, docs/visual-language.md, and the dependency task outputs.
2. Integrate the completed runtime, simulation, renderer, player combat, enemies, waves, HUD, pause, failure, and restart into a playable local /game flow.
3. Keep the implementation host-authoritative in shape and canonical only: no backwards compatibility branches, no fallbacks, no shims, no dual contract support.
4. Add focused integration tests for outcomes not covered by lower-level tasks.
5. Update canonical docs where the integrated loop defines or clarifies current product behavior.
6. Run lint, typecheck, tests, and relevant browser/build verification before finalization.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replacement worker discovery complete before implementation. L2 context brief: reviewed AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution guide, TASK-9/TASK-19/TASK-20/TASK-21, docs/stack.md, docs/gameplay.md, docs/simulation.md, docs/visual-language.md, runtime shell/input, HUD mapper/overlay, simulation core/types, renderer frame/Pixi boundary, physics collision/world, and nearby runtime/HUD/simulation/weapon/enemy/wave/physics/rendering tests. Closest patterns are explicit simulation lifecycle APIs, serializable snapshots feeding HUD/rendering, runtime input queued only while running, and pure mapper tests. Main integration gap is that /game still auto-starts preview-seeded demo content; pickups also exist as data/collection but need canonical in-flow spawning so local combat exercises pickups without preview fixtures. Proceeding within TASK-9 scope; no commit.

Implemented local playable integration through the canonical runtime/simulation boundary. `/game` now creates a local-playable simulation in lobby state instead of auto-starting preview-seeded enemies/projectiles/pickups. Added a runtime-owned canonical local config, host-owned pickup spawning for wave clears, enemy drops, and destroyed crates, and integration tests for no-preview lobby start, same-browser input queued into host simulation commands, wave clear pickup collection, pause/resume, failure, restart, and manual end. Updated docs/stack.md, docs/gameplay.md, and docs/simulation.md for the local `/game` flow and current pickup/destruction rules. Validation passed: targeted gameplay/runtime tests, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare` (with existing sourcemap/chunk-size warnings). Browser verification is still required before finalization because the Codex in-app browser backend was unavailable (`no Codex IAB backends were discovered`), and a local dev smoke request returned `503 Dev server is unavailable` despite the dev server reporting ready. Required supervisor check: open `/game` in a real browser, confirm it starts at the Ready HUD with no preview enemies/projectiles/pickups, click Start run, confirm wave enemies spawn, player 1/2 controls work, Pause/Resume/Restart/End work, failure end state appears when players go down, and there are no console errors.

Supervisor completed the required browser verification after the worker handoff by running the built Cloudflare Worker preview at `http://localhost:8787/game`. The Ready lobby, no-preview start state, wave spawn, natural failure, restart, pause/resume/end flow, and zero console errors were verified before marking TASK-9 Done.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented the first local playable /game combat loop. The runtime now creates a canonical host-owned local match in the lobby, starts waves only from the HUD, removes preview-seeded enemies/projectiles/pickups, and resets through the same canonical config. Added deterministic host-owned pickup spawning for intermissions, every fifth enemy defeat, and destroyed crates, with docs updated in gameplay, simulation, and stack docs. Added integration coverage for local match setup, host-queued same-browser inputs, waves, pickups, pause, failure, restart, and manual end.

Validation: supervisor reran focused tests (`pnpm test tests/game-local-playable.test.ts tests/game-runtime.test.ts tests/game-simulation.test.ts tests/game-waves.test.ts tests/game-weapons.test.ts tests/game-physics.test.ts tests/game-hud.test.ts tests/game-rendering.test.ts`) with 8 files / 41 tests passing, then `pnpm validate` with lint, typecheck, all 13 test files / 61 tests, Cloudflare build, and Wrangler dry-run passing. Build emitted existing non-fatal Nuxt/Tailwind sourcemap warnings and the existing large chunk warning. Browser verification used built Worker preview at `http://localhost:8787/game`: lobby showed Ready with 0 threats, Start run spawned wave enemies, failure reached Everyone is down with no console errors, restart returned to Ready, and pause/resume/end flow worked.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
