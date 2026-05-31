---
id: TASK-98
title: Smooth online guest player movement
status: Done
assignee:
  - Codex
created_date: '2026-05-31 14:19'
updated_date: '2026-05-31 14:56'
labels:
  - multiplayer
  - rendering
  - bug
dependencies: []
modified_files:
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/components/game/runtime/online-guest-prediction.ts
  - tests/game-runtime.test.ts
  - docs/protocol.md
priority: high
ordinal: 66000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Online guests currently see their own fighter respond only after host-authored snapshots arrive. Enemy movement is host-driven and appears smooth, but the local online player feels laggy because pending guest inputs are tracked for reconciliation and not used for presentation. Smooth the guest player's visible movement without moving gameplay authority away from the host browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Online guest rendering applies local presentation prediction for the current guest fighter using unacknowledged inputs already sent to the host.
- [x] #2 Prediction affects only the guest's local rendered snapshot and does not send position, health, pickup, projectile, enemy, or other gameplay state to the host.
- [x] #3 Host-authored snapshots remain authoritative and clear acknowledged pending inputs through existing input sequence reconciliation.
- [x] #4 Remote players, zombies, projectiles, pickups, and arena objects continue to render from host snapshots without guest-side gameplay authority.
- [x] #5 Tests cover guest prediction/reconciliation behavior and guard that prediction is scoped to the local guest player.
- [x] #6 Relevant canonical docs describe guest-side prediction as presentation-only if the existing docs do not already cover the behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace pending-input-list replay with bounded latest-input presentation prediction based on elapsed time since the latest host snapshot was received.
2. Keep prediction scoped to the current guest's fighter and perform a shallow snapshot/player clone instead of cloning the full snapshot tree.
3. Reset the prediction clock on new host snapshot sequence numbers so host snapshots remain authoritative and acknowledgement clearing still controls pending inputs.
4. Update tests to cover bounded latest-input prediction and no full-list replay behavior.
5. Re-run targeted runtime/session tests, typecheck, lint, full tests, format check, and multi-client smoke before recommitting/pushing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery: GuestPeerSession already stores unacknowledged GuestPredictionInput values and exposes them through render.reconciliation.pendingInputs, but OnlineGuestRuntimeShell renders only the latest host snapshot. This explains input latency for the local online player while host-driven enemies remain smooth. Existing docs in docs/stack.md allow guests to predict their own player movement as presentation-only authority.

Validation passed: bun test tests/game-runtime.test.ts; bun test tests/game-multiplayer-session.test.ts; bun run typecheck; bun run lint; bun run test; bun run format:check; bun run validate:multi-client -- --url http://127.0.0.1:8787 --timeout 30000. In-app browser reload check was attempted but the browser plugin reported no Codex browser route for the current session.

Regression after initial completion: replaying the whole pending input list every render frame creates a sawtooth. The guest runs farther ahead as pending inputs accumulate, then snaps back when host snapshots acknowledge them. Full structuredClone prediction also adds avoidable per-frame CPU pressure on same-machine testing.

Follow-up correction: replaced full pending-queue replay with latest-input prediction bounded by elapsed time since the last host snapshot, and changed prediction to shallow-clone only the players array/current fighter. Validation passed after correction: bun test tests/game-runtime.test.ts tests/game-multiplayer-session.test.ts; bun run typecheck; bun run lint; bun run test; bun run format:check; bun run validate:multi-client -- --url http://127.0.0.1:8787 --timeout 30000.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a corrected presentation-only smoothing path for the current guest's fighter. The first attempt replayed all pending inputs per render frame, which could make the guest run ahead and snap back on acknowledgement; the corrected version uses only the latest unacknowledged input and bounds prediction by elapsed time since the last host snapshot. The prediction shallow-clones only the players array/current fighter, keeps host snapshots authoritative, and leaves remote players, enemies, projectiles, pickups, arena objects, health, and match state host-authored. Runtime tests now verify scoped/latest-input prediction and no full-snapshot mutation, and protocol docs clarify prediction remains presentation-only.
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
