---
id: TASK-99.14
title: Smooth guest rendering between host snapshots
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 17:18'
updated_date: '2026-05-31 17:22'
labels:
  - runtime
  - multiplayer
  - rendering
dependencies: []
references:
  - app/game/multiplayer/session.ts
  - app/components/game/runtime/online-guest-prediction.ts
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - tests/game-multiplayer-session.test.ts
  - tests/game-runtime.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - app/game/multiplayer/session.ts
  - app/components/game/runtime/online-guest-prediction.ts
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - tests/game-multiplayer-session.test.ts
  - tests/game-runtime.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 81000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a reusable guest presentation interpolation path so online guests render remote host-authored movement smoothly between received snapshots. The interpolation must preserve the host-authoritative simulation contract: it may adjust presentation positions/velocities for rendering, but it must not create gameplay authority or alter queued input, reconciliation, or simulation state. This supports the Bevy/Lightyear migration because Bevy snapshots are already mapped into the same renderer-facing host snapshot shape, while the production session still uses JSON until the explicit session switch.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Guest render state exposes a meaningful interpolation alpha derived from previous/current host snapshots instead of always reporting a fully current snapshot.
- [x] #2 Online guest rendering interpolates remote players, enemies, projectiles, and arena objects between previous and current host snapshots before local-player prediction is applied.
- [x] #3 Local guest player prediction still uses pending inputs after interpolation and continues to reconcile against the host's last applied input sequence.
- [x] #4 Interpolation is presentation-only: authoritative snapshots, queued commands, and multiplayer protocol payloads are not mutated.
- [x] #5 Focused tests cover interpolation alpha and interpolated entity positions for representative player, enemy, projectile, and arena-object snapshots.
- [x] #6 Canonical docs describe guest-side presentation interpolation as part of the migration path toward smooth Bevy/Lightyear gameplay while preserving host authority.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the existing `GuestRenderState.previousSnapshot/currentSnapshot` pair to compute an interpolation alpha from host tick spacing and the time since the current snapshot arrived.
2. Add a reusable online guest presentation interpolation helper beside the existing local-player prediction helper. Interpolate entity presentation fields by stable entity id without mutating authoritative snapshots.
3. Update `OnlineGuestRuntimeShell` to interpolate the authoritative render snapshot first, then apply existing local-player prediction from pending inputs.
4. Add focused tests for interpolation alpha, entity interpolation, non-mutation, and local-player prediction after interpolation.
5. Update canonical docs to describe guest-side interpolation as presentation-only and run targeted plus full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented guest-side presentation interpolation on top of existing previous/current host snapshot state. Interpolation is intentionally isolated to the render snapshot, then existing local-player prediction applies pending inputs for the current guest fighter.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Guest sessions now compute interpolation alpha from the current host snapshot interval instead of reporting a constant fully-current value. Online guest rendering now interpolates host-authored players, enemies, projectiles, and arena objects by stable entity id before applying the existing local-player prediction pass.

The interpolation path is presentation-only: it returns render snapshots without mutating authoritative host snapshots, protocol payloads, queued input, or reconciliation state. Docs now describe this smoothing behavior as part of the Bevy/Lightyear migration path while preserving host authority.

Validation passed: `bunx vitest run tests/game-runtime.test.ts tests/game-multiplayer-session.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
