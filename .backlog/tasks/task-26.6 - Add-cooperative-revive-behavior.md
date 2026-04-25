---
id: TASK-26.6
title: Add cooperative revive behavior
status: Done
assignee:
  - Codex
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 20:39'
labels:
  - gameplay
  - coop
  - simulation
  - hud
milestone: m-0
dependencies:
  - TASK-25
  - TASK-26.1
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/protocol.md
  - docs/simulation.md
  - app/game/simulation/simulation-core.ts
  - app/game/hud/hud-state.ts
  - app/components/game/hud/GameHudOverlay.vue
  - tests/game-waves.test.ts
  - tests/game-hud.test.ts
  - tests/game-multiplayer-protocol.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a cooperative reason to protect and recover teammates by introducing canonical revive behavior for downed players. The host simulation must own revive timing, eligibility, interruption, health restored, and failure conditions. UI copy should remain player-facing and avoid networking/backend terminology.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A downed player can be revived by an alive teammate under clear proximity/time rules owned by the host simulation.
- [x] #2 Revive behavior is interruptible or blocked by documented combat conditions and does not allow downed players to move, fire, collect pickups, or block enemies before revival completes.
- [x] #3 Match failure occurs only when every active player is down and no revive can complete under the canonical rules.
- [x] #4 HUD/protocol-facing state exposes enough player-friendly revive progress/status for local and guest rendering without moving authority out of simulation.
- [x] #5 Focused tests cover revive success, interruption/blocking, match-end interaction, HUD copy/state, docs updates, lint, typecheck, unit tests, browser smoke, and whitespace checks.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md and canonical gameplay/simulation/protocol/HUD docs before changing player recovery behavior.
2. Define one canonical revive rule set directly in simulation state: alive teammate proximity, required hold time, interruption/blocking conditions, and restored health.
3. Add host-owned revive progress/status to snapshots and DataChannel host snapshots so HUD/render/audio can consume it without duplicating authority.
4. Update HUD/render/audio presentation with player-facing revive progress and canonical `player-revived` events; remove provisional non-canonical revive event handling.
5. Add focused simulation, HUD, protocol, audio, and multiplayer tests for revive success, interruption/blocking, match-end interaction, and snapshot/event delivery.
6. Update canonical docs and run targeted tests, lint, typecheck, full unit tests, `git diff --check`, and local browser/multi-client validation where applicable.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Coordinator started TASK-26.6 after TASK-26.5 passed local targeted verification. Canonical revive baseline for worker: simple host-owned proximity hold by an alive teammate, interrupted by lost proximity/downing/blocking combat condition, partial health restored, and no downed player movement/fire/pickup/blocking. Worker should choose exact constants conservatively and document them.

Discovery complete. Treating the recorded plan as approved by assignment. Implementation will add a host-owned proximity hold revive with a combat block near the downed player, expose revive progress through player snapshot state, publish canonical `player-revived`, and update HUD/render/audio/protocol/docs/tests without touching unrelated sibling changes.

Validation completed for TASK-26.6: targeted revive/HUD/render/audio/protocol/session tests passed, `bun run lint` passed, `bun run typecheck` passed, `bun run test` passed with 18 files and 114 tests, `git diff --check` passed, and `bun run validate:multi-client` passed against the local dev worker.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented cooperative revive behavior as host-owned simulation state. Downed players now expose revive progress in snapshots, can be revived by an alive teammate within 1.25 world units for 180 ticks, reset progress on lost proximity/reviver down/combat block, and return alive with 35 health on completion. Active enemies within 2.25 world units of the downed player block revive progress.

Added the canonical `player-revived` gameplay event, wired it through DataChannel event validation/publication, render effects, and audio cues, and removed the provisional audio handling for unsupported revive event names. HUD and render consumers now show player-facing revive progress/blocked status from snapshots without owning gameplay authority.

Updated canonical gameplay, simulation, protocol, and visual-language docs. Added focused simulation, HUD, rendering, audio, protocol, and session coverage for revive success, interruption/blocking, downed restrictions, event/snapshot delivery, and unsupported event rejection. Validation passed: targeted tests, `bun run lint`, `bun run typecheck`, `bun run test`, `git diff --check`, and `bun run validate:multi-client`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
