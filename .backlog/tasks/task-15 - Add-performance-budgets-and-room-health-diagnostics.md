---
id: TASK-15
title: Add performance budgets and room health diagnostics
status: Done
assignee:
  - Worker TASK-15
created_date: '2026-04-24 20:06'
updated_date: '2026-04-25 11:46'
labels:
  - performance
  - game
  - networking
milestone: MVP foundation
dependencies:
  - TASK-9
  - TASK-11
  - TASK-12
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add runtime diagnostics and practical performance guardrails for host-authoritative rooms. The goal is to keep LAN and online rooms understandable when the host browser, peer count, entity count, or network quality becomes the limiting factor.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The game tracks host simulation health using metrics such as tick duration, render frame rate, dynamic body count, active enemy count, peer count, and outbound snapshot rate.
- [x] #2 The networking layer tracks peer latency, connection state, snapshot size or send volume, and recent packet or message cadence where available.
- [x] #3 The host UI can surface overload or connection-health problems in player-friendly language without exposing unnecessary implementation details.
- [x] #4 The simulation has documented entity, physics, snapshot, and room-size budgets for the first playable version, including what happens when budgets are exceeded.
- [x] #5 Performance-sensitive systems avoid unbounded gameplay-relevant debris, enemy, projectile, or snapshot growth.
- [x] #6 Automated tests cover budget enforcement where practical, and manual profiling steps are documented for browser performance checks.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, docs/stack.md, docs/gameplay.md, docs/protocol.md, TASK-9/TASK-11/TASK-12/TASK-18 records, simulation/runtime/HUD/multiplayer session code, and existing tests. 2. Define canonical first-playable budgets for simulation tick health, rendering, dynamic bodies, enemies, projectiles, debris, snapshot/send volume, and peer health. 3. Implement bounded diagnostics and budget enforcement in the simulation/runtime/networking surfaces without changing TURN/signaling configuration. 4. Surface host room health in player-friendly UI copy, omitting networking internals unless required for action. 5. Document budgets and manual profiling steps in current-state docs. 6. Add focused automated coverage for practical budget enforcement and diagnostics data shape. 7. Run lint, typecheck, full tests, Cloudflare validation, git diff --check, and any targeted profiling/smoke checks before finalization.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Supervisor assignment: worker owns performance budgets and room health diagnostics for TASK-15. Write scope includes simulation/runtime diagnostics, peer-session health metrics, host-facing HUD/lobby health UI where needed, performance docs, and TASK-15 tests. Avoid TURN credential/configuration code owned by TASK-13 unless explicitly coordinated. Hard constraint: no backward compatibility, fallback modes, legacy shapes, shims, dual-read/dual-write paths, or gameplay logic in Workers/Durable Objects. Worker must not commit; final status must list files changed, validation run, blockers, and need help.

Worker TASK-15 started implementation. Mandatory setup completed: AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution/finalization resources, context-hunter skill, current worktree status, and TASK-15 record reviewed. Existing dirty files are TASK-13 task note and TASK-15 task file; code work will avoid TASK-13 TURN/signaling ownership unless required.

TASK-15 discovery/context brief: classified L2 because the work spans simulation metrics/budget enforcement, peer-session diagnostics, HUD copy/UI, protocol/simulation docs, and tests. Reviewed canonical docs and dependency tasks TASK-9/TASK-11/TASK-12/TASK-18 plus simulation core/types, runtime shell, HUD mapper/overlay, multiplayer protocol/session/room code, renderer frame tests, simulation/waves/weapons/local-playable/HUD/session tests. Chosen pattern: keep simulation authority in app/game/simulation snapshots and gameplay events, keep WebRTC/peer metrics in app/game/multiplayer session snapshots, and map player-facing copy through the existing HUD state mapper. Main risks: avoid putting gameplay logic in Workers/Durable Objects, avoid TURN/signaling configuration owned by TASK-13, and prevent unbounded defeated enemy / consumed pickup / projectile / debris records from bloating authoritative snapshots.

Implemented first pass of TASK-15: simulation snapshots now expose bounded host health diagnostics; runtime records render frame duration; simulation enforces projectile/dynamic-body/debris growth budgets and prunes defeated enemies/collected pickups from authoritative snapshots; peer sessions now track connection/message/snapshot byte metrics and perform host ping / guest pong responsiveness checks; HUD maps health issues to player-facing copy without WebRTC/signaling terminology. Focused TASK-15 tests passed: `pnpm test tests/game-performance.test.ts tests/game-hud.test.ts tests/game-multiplayer-protocol.test.ts tests/game-multiplayer-session.test.ts tests/game-local-playable.test.ts`. Docs updated in stack, simulation, and protocol; full required validation still pending.

Final TASK-15 validation completed successfully: focused TASK-15 tests passed, `pnpm lint` passed, `pnpm typecheck` passed, `pnpm test` passed with 18 files / 89 tests, `pnpm validate:cloudflare` passed with existing non-fatal sourcemap/chunk-size warnings, and `git diff --check` passed. Manual browser profiling was not run; docs/simulation.md now contains the canonical profiling checklist. TASK-15 is ready for supervisor review/finalization and remains uncommitted.

Supervisor review fix: aligned outbound snapshot health cadence with the canonical 20/s budget. The immediate match-start lifecycle snapshot now updates last-snapshot byte diagnostics but is excluded from the rolling per-second cadence count, so normal 20 Hz publishing no longer creates a false `snapshot-budget-full` issue. Updated protocol/simulation docs and the peer-session diagnostic test expectation from 21 to 20. Validation pending rerun.

Post-review validation completed after the snapshot cadence fix: focused TASK-15 tests passed, `pnpm lint` passed, `pnpm typecheck` passed, `pnpm test` passed with 18 files / 89 tests, `pnpm validate:cloudflare` passed with existing non-fatal sourcemap/chunk-size warnings, and `git diff --check` passed. TASK-15 remains uncommitted and ready for supervisor review/finalization.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented canonical performance budgets and room health diagnostics for TASK-15. Simulation snapshots now include host health metrics for tick cost, render frame rate, dynamic bodies, active enemies, projectiles, gameplay debris, peer count, outbound snapshot cadence, and last snapshot size. The runtime records render frame duration, peer sessions record connection state/message cadence/send volume/snapshot bytes and host ping / guest pong responsiveness, and the HUD maps overload issues to player-facing copy without exposing networking internals.

Added budget enforcement for the first playable room: wave spawning respects the 24 active enemy and 96 dynamic-body caps, weapon fire waits when projectile or dynamic-body budgets are full without spending ammo/cooldown, gameplay debris is capped, and defeated enemies / collected pickups are removed from authoritative snapshots after their events are emitted. Updated docs/stack.md, docs/simulation.md, and docs/protocol.md with the canonical budgets, exceeded-budget behavior, peer diagnostics, and manual browser profiling steps.

Supervisor review fix: normal host session startup now excludes the immediate match-start lifecycle snapshot from the rolling 20/s cadence count while still updating last-snapshot byte diagnostics. The canonical budget remains 20 running snapshots per second, and tests assert normal 20 Hz publishing does not emit `snapshot-budget-full`.

Validation passed after the review fix: focused TASK-15 tests; pnpm lint; pnpm typecheck; pnpm test (18 files / 89 tests); pnpm validate:cloudflare; git diff --check. Cloudflare build emitted the existing non-fatal Nuxt/Tailwind sourcemap warnings and existing large chunk warning, then Wrangler dry-run passed. Manual profiling was documented in docs/simulation.md; no browser profiling session was run in this worker handoff.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
