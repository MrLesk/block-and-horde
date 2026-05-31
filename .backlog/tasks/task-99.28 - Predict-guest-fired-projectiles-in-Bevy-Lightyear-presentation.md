---
id: TASK-99.28
title: Predict guest-fired projectiles in Bevy Lightyear presentation
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 19:16'
updated_date: '2026-05-31 19:22'
labels:
  - bevy
  - lightyear
  - gameplay
  - smoothness
dependencies: []
references:
  - app/components/game/runtime/online-guest-prediction.ts
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - tests/game-runtime.test.ts
  - tests/game-multiplayer-room.test.ts
  - game-bevy/src/lib.rs
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/stack.md
modified_files:
  - app/components/game/runtime/online-guest-prediction.ts
  - docs/bevy-lightyear-runtime.md
  - tests/game-runtime.test.ts
  - tests/game-multiplayer-room.test.ts
parent_task_id: TASK-99
priority: high
ordinal: 95000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Online guest presentation currently predicts the current guest fighter movement and firing flag while waiting for Bevy Lightyear host snapshots, but guest-fired rounds still appear only after the host-authored projectile arrives. Add presentation-only projectile prediction for unacknowledged firing input so shooting feels immediate for the guest while the host remains authoritative. Predicted projectiles must be temporary renderer-facing snapshot data only and disappear once the host acknowledges the input or provides authoritative projectiles.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 While a guest has unacknowledged firing input and no matching host acknowledgement yet, the guest presentation snapshot includes temporary projectile data for the current guest's selected weapon so the renderer can show immediate local rounds without waiting for a host snapshot.
- [x] #2 Predicted projectiles are presentation-only: they use ids that cannot collide with authoritative Bevy projectile ids, never enter host simulation, and are removed once the relevant input is acknowledged by the host snapshot.
- [x] #3 Predicted projectile positions advance from the current guest fighter using the same weapon direction, spread, speed, lifetime, damage, knockback, and blast metadata as the Bevy runtime for pistol, shotgun, and grenade presentation.
- [x] #4 Focused runtime tests cover local guest projectile prediction, acknowledgement cleanup, non-firing/no-ammo/cooldown rejection, and preservation of remote authoritative projectiles.
- [x] #5 A Bevy Lightyear room test proves a firing guest gets immediate predicted projectiles before host acknowledgement and then reconciles to authoritative projectiles after host snapshots arrive, while still using binary Lightyear packets and no JSON host snapshots.
- [x] #6 Docs describe guest projectile prediction as presentation-only and keep host authority clear.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `online-guest-prediction.ts` with presentation-only projectile prediction from unacknowledged `GuestPredictionInput` entries. Derive weapon behavior from the current renderer-facing snapshot, using Bevy-equivalent constants for projectile speed, damage, knockback, spawn offsets, lifetimes, spread, fuse, and blast radius.
2. Keep prediction scoped and reversible: only add predicted projectiles for the current guest's pending firing inputs that are newer than the last host-applied input, gate on alive status, weapon availability, cooldown, and ammo, and use `prediction:<playerId>:<inputSeq>` ids that cannot collide with Bevy authoritative ids.
3. Preserve authoritative state arrays by cloning only when predicted projectiles are added; leave remote authoritative projectiles and non-player entities intact.
4. Add focused runtime tests for pistol/shotgun/grenade prediction, host acknowledgement cleanup, no-ammo/cooldown/non-firing rejection, and remote projectile preservation.
5. Add a Bevy Lightyear room test for immediate pre-ack projectile presentation and post-ack reconciliation over binary Lightyear packets.
6. Update `docs/bevy-lightyear-runtime.md` to document presentation-only guest projectile prediction, then run targeted tests and full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented renderer-only guest projectile prediction for Bevy Lightyear guests. Unacknowledged firing inputs now append temporary `prediction:` projectile snapshots for pistol, shotgun, and grenade using Bevy-matched projectile constants, and acknowledged inputs stop producing predicted projectiles. Added focused runtime coverage for projectile creation, cleanup, rejection cases, and remote projectile preservation, plus a room-level Bevy Lightyear test proving immediate pre-ack prediction and post-ack authoritative reconciliation over binary packets. Validation passed: `bunx vitest run tests/game-runtime.test.ts tests/game-multiplayer-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run check:game-bevy`, `bun run test`, and `bun run format:check`.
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
