---
id: TASK-99.29
title: Smooth online host Bevy presentation between fixed ticks
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 19:25'
updated_date: '2026-05-31 19:30'
labels:
  - bevy
  - lightyear
  - runtime
  - smoothness
dependencies: []
references:
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/components/game/runtime/online-guest-prediction.ts
  - app/game/multiplayer/room.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/rendering/render-frame.ts
  - tests/game-runtime.test.ts
  - tests/game-multiplayer-room.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - >-
    .backlog/tasks/task-99.29 -
    Smooth-online-host-Bevy-presentation-between-fixed-ticks.md
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/components/game/runtime/online-host-presentation.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/multiplayer/room.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - tests/game-bevy-adapter.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-runtime.test.ts
parent_task_id: TASK-99
priority: high
ordinal: 96000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Online guests now interpolate and predict renderer-facing Bevy snapshots, but the online host still renders the fixed-tick host snapshot directly each animation frame. Add presentation-only host smoothing so local host players, remote players, zombies, projectiles, and dynamic arena objects can render between Bevy fixed ticks without changing host authority or Lightyear replication. Pickups remain snapshot-anchored because the current simulation contract has no pickup velocity.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The online host runtime renders a presentation snapshot every animation frame, even when the Bevy simulation did not advance a fixed tick, so host-side player, zombie, projectile, and dynamic arena-object motion is not limited to visible fixed-tick jumps.
- [x] #2 Host presentation smoothing is renderer-only: it does not mutate the authoritative simulation snapshot, does not alter queued input or Lightyear snapshot publication, and leaves event/audio handling tied to authoritative step results.
- [x] #3 The smoothing uses authoritative snapshot velocity and Bevy accumulator timing with a bounded prediction window, and it does not move downed players, destroyed arena objects, unavailable pickups, or inactive/spawning/defeated enemies as active motion.
- [x] #4 Focused runtime tests cover player, enemy, projectile, and dynamic arena-object presentation advancement, pickup preservation, no-op cases, mutation safety, and OnlineHostRuntimeShell integration.
- [x] #5 A Bevy Lightyear room test proves a host can render a smoothed presentation snapshot on a sub-frame with zero fixed ticks advanced while the authoritative match snapshot remains unchanged and binary Lightyear state packets remain the room transport.
- [x] #6 Docs describe host presentation smoothing as presentation-only and keep the host-owned Bevy simulation as the only gameplay authority.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a small `online-host-presentation.ts` helper beside the guest prediction helper. It will clone only moved arrays, derive seconds from Bevy accumulator milliseconds with a 75 ms cap, and advance alive players, active enemies, live projectiles, and intact dynamic arena objects by current velocity while preserving pickups and inactive entities.
2. Wire `OnlineHostRuntimeShell.vue` to render the presentation snapshot after each authoritative `stepMatch`, while keeping `simulationSnapshot`, HUD state, input camera, audio cues, and guest publication on the authoritative snapshot.
3. Add focused `tests/game-runtime.test.ts` coverage for advancement, no-op entities, mutation safety, and shell integration.
4. Add `tests/game-multiplayer-room.test.ts` coverage using Bevy Lightyear: advance to a host tick, apply a sub-frame step with zero ticks advanced, verify presentation moves while `host.matchSnapshot()` stays authoritative and state traffic remains binary.
5. Update runtime/protocol docs, run targeted tests and full validation, then finalize the Backlog task.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented renderer-only smoothing for the online host Bevy presentation path. Zero-tick Bevy adapter steps now preserve the last authoritative snapshot and velocity instead of remapping same-tick snapshots, and `OnlineHostRuntimeShell` renders a presentation snapshot advanced by bounded accumulator time while keeping HUD/input/audio and Lightyear publication on authoritative snapshots. Added focused runtime tests for player, enemy, projectile, dynamic arena object, pickup-preservation, no-op, mutation-safety, and shell wiring; added adapter coverage for zero-tick velocity preservation; added a Bevy Lightyear room test for sub-frame host smoothing with unchanged authoritative state and binary state transport. Updated runtime/protocol docs. Validation passed: `bunx vitest run tests/game-runtime.test.ts tests/game-multiplayer-room.test.ts tests/game-bevy-adapter.test.ts`, `bun run lint`, `bun run typecheck`, `bun run check:game-bevy`, `bun run test`, and `bun run format:check`.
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
