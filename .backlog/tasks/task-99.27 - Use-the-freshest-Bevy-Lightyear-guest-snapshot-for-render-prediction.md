---
id: TASK-99.27
title: Use the freshest Bevy Lightyear guest snapshot for render prediction
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 19:09'
updated_date: '2026-05-31 19:14'
labels:
  - bevy
  - lightyear
  - gameplay
  - smoothness
dependencies: []
references:
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/components/game/runtime/online-guest-prediction.ts
  - app/game/multiplayer/session.ts
  - tests/game-runtime.test.ts
  - tests/game-multiplayer-room.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/stack.md
modified_files:
  - >-
    .backlog/tasks/task-99.27 -
    Use-the-freshest-Bevy-Lightyear-guest-snapshot-for-render-prediction.md
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/components/game/runtime/online-guest-prediction.ts
  - docs/bevy-lightyear-runtime.md
  - tests/game-multiplayer-room.test.ts
  - tests/game-runtime.test.ts
parent_task_id: TASK-99
priority: high
ordinal: 94000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Online guest rendering should present the newest host-authored Bevy Lightyear snapshot available in the current animation frame. The current guest runtime can call `sendInput`, which may drain fresh Lightyear snapshots through `peerSnapshot`, but then render using the authoritative snapshot computed before that send. Tighten the guest render loop so interpolation, pending-input prediction, HUD state, and renderer frames all derive from the same freshest peer snapshot, and cover this with focused tests plus a dense Bevy Lightyear room smoke path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Online guest render frames recompute the authoritative simulation snapshot after any input send that may drain Bevy Lightyear snapshots, so interpolation and presentation prediction use the freshest current/previous host snapshots from the same peer state.
- [x] #2 Pending-input prediction still applies only to the current guest fighter, but uses the latest pending-input queue and latest snapshot receive time after the frame's input send.
- [x] #3 A focused runtime test guards against rendering with a stale authoritative snapshot after `sendInput` refreshes the guest peer state.
- [x] #4 A dense Bevy Lightyear room smoke test drives at least two online guests, active enemies, and firing/projectiles through the binary Lightyear path, proving both guests receive monotonic host ticks and reconciled inputs without JSON host snapshots.
- [x] #5 Docs capture the guest render-frame ordering requirement or validation coverage for smooth Bevy Lightyear presentation.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Refactor `OnlineGuestRuntimeShell.vue` render-frame ordering so it sends the current frame's input using the best snapshot available before input, then refreshes the peer state, recomputes the authoritative snapshot from the latest `currentSnapshot`, and updates the latest snapshot receive timestamp before interpolation/prediction/rendering.
2. Keep prediction presentation-only: reuse `interpolateOnlineGuestPresentationSnapshot` and `applyOnlineGuestPresentationPrediction`, but feed them the refreshed peer state and timestamp so only the current guest fighter is predicted from the latest pending inputs.
3. Add a focused runtime test for the ordering contract. Prefer extracting a tiny pure helper if that keeps the test behavioral instead of brittle component-string assertions.
4. Add a dense Bevy Lightyear room smoke test with two online guests, active enemies, and firing. The test should prove binary Lightyear packets are used, JSON host snapshots are absent, host ticks are monotonic for both guests, and each guest's input is reconciled.
5. Update `docs/bevy-lightyear-runtime.md` with the render-frame ordering/validation note, then run targeted tests and the full repo validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the guest render-frame ordering fix by moving host-snapshot conversion and timing into a shared presentation helper. `OnlineGuestRuntimeShell.vue` now sends input using the best snapshot available before input, refreshes the peer state, recomputes authoritative/previous snapshots from that refreshed peer, updates the receive timestamp, and only then interpolates/predicts/renders. Added a behavioral runtime test for freshest-snapshot resolution and a dense two-guest Bevy Lightyear smoke path with active enemies and firing/projectiles. Validation passed: bunx vitest run tests/game-runtime.test.ts tests/game-multiplayer-room.test.ts, bun run lint, bun run typecheck, bun run check:game-bevy, bun run test, bun run format:check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Refactored online guest presentation state so render frames use the freshest Bevy Lightyear peer snapshot after sending input, avoiding stale pre-input snapshots for interpolation and prediction.
- Moved host-snapshot conversion/timing into a testable helper and kept prediction scoped to the current guest fighter.
- Added focused runtime coverage and a dense two-guest Bevy Lightyear room smoke test with active enemies and firing/projectiles over binary Lightyear packets.
- Documented the render-frame ordering requirement in the Bevy Lightyear runtime doc.

Validation:
- bunx vitest run tests/game-runtime.test.ts tests/game-multiplayer-room.test.ts
- bun run lint
- bun run typecheck
- bun run check:game-bevy
- bun run test
- bun run format:check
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
