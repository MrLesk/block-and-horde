---
id: TASK-98
title: Smooth online guest player movement
status: Done
assignee:
  - Codex
created_date: '2026-05-31 14:19'
updated_date: '2026-05-31 14:43'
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
1. Add a small presentation-only prediction path for the current guest's fighter, keyed by the guest player id and existing unacknowledged input sequence list.
2. Apply prediction only to a cloned render snapshot exposed to the guest runtime; do not change outbound protocol messages, host simulation state, or non-player entities.
3. Keep existing reconciliation authoritative: host snapshots clear acknowledged pending inputs using lastAppliedInputSeq, and prediction only uses the remaining unacknowledged inputs.
4. Wire the guest runtime to render the predicted snapshot while keeping host-authored snapshots as the source for events, lifecycle, health, and reconciliation metadata.
5. Add focused tests for prediction scoping and acknowledgement clearing, plus update docs to use the player-facing wording "current guest's fighter" / presentation-only prediction.
6. Run targeted multiplayer/runtime tests, then lint, typecheck, full tests, format check, and multi-client smoke before commit/push.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery: GuestPeerSession already stores unacknowledged GuestPredictionInput values and exposes them through render.reconciliation.pendingInputs, but OnlineGuestRuntimeShell renders only the latest host snapshot. This explains input latency for the local online player while host-driven enemies remain smooth. Existing docs in docs/stack.md allow guests to predict their own player movement as presentation-only authority.

Validation passed: bun test tests/game-runtime.test.ts; bun test tests/game-multiplayer-session.test.ts; bun run typecheck; bun run lint; bun run test; bun run format:check; bun run validate:multi-client -- --url http://127.0.0.1:8787 --timeout 30000. In-app browser reload check was attempted but the browser plugin reported no Codex browser route for the current session.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added presentation-only prediction for the current guest's fighter using the guest session's existing unacknowledged input list. The guest runtime now re-reads reconciliation state after sending input, clones the authoritative host snapshot for rendering, and advances only the current guest's fighter by pending movement/aim inputs. Host snapshots remain authoritative, acknowledged inputs are still cleared by lastAppliedInputSeq, and remote players/enemies/projectiles/pickups/arena objects stay host-authored. Added focused runtime tests for prediction scoping and immutability, and updated protocol docs to clarify that guest prediction is presentation-only.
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
