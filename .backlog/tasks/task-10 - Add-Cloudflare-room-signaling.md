---
id: TASK-10
title: Add Cloudflare room signaling
status: Done
assignee:
  - Worker TASK-10
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 21:17'
labels:
  - networking
  - cloudflare
  - signaling
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
  - TASK-18
references:
  - 'https://developers.cloudflare.com/durable-objects/best-practices/websockets/'
  - >-
    https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 10000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement WebSocket-based room signaling on Cloudflare Workers with a Durable Object per room. This task coordinates WebRTC handshakes according to the canonical gameplay and protocol docs only; it must not run gameplay simulation or make Cloudflare authoritative for the match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Cloudflare Worker WebSocket endpoint supports creating a room and joining an existing room according to the canonical protocol doc.
- [x] #2 Each active room is coordinated by a Durable Object that tracks the host socket, guest sockets, room metadata, and cleanup when the room empties.
- [x] #3 The signaling flow relays SDP offers, SDP answers, and ICE candidates between host and guests using the canonical message envelopes.
- [x] #4 Room signaling handles host disconnect, guest disconnect, duplicate join attempts, room-not-found, host-left, and empty-room cleanup in the way defined by the gameplay and protocol docs.
- [x] #5 Durable Object WebSocket lifecycle behavior is intentionally handled, including hibernation or non-hibernation choice, restart behavior, socket attachment or reconstruction strategy, and cleanup semantics.
- [x] #6 Tests cover Durable Object room state transitions, signaling message validation, disconnect cleanup, and lifecycle behavior where the local test environment supports them.
- [x] #7 No gameplay simulation, physics, combat, or authoritative match state runs in Workers or Durable Objects.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context brief: L2 task. Canonical docs require Cloudflare to coordinate signaling only, with host browser authoritative for gameplay. Current repo has no server/signaling code; Nuxt builds with Nitro `cloudflare_module`; TASK-14 has unrelated dirty asset/doc work that must be left untouched.

Implementation plan:
1. Add a custom Cloudflare module entry under `server/cloudflare/signaling/` that keeps the Nuxt Worker handler and intercepts the signaling WebSocket endpoint before normal app handling.
2. Add `RoomSignalingDurableObject` per `roomId`, configured through Nitro/Wrangler durable object binding and migration, using Cloudflare's hibernation WebSocket API (`ctx.acceptWebSocket`) with socket attachments plus stored room metadata so state can be reconstructed after hibernation/restart.
3. Implement the protocol v1 signaling envelopes exactly from `docs/protocol.md`: create-room, join-room, local-seat-state, room-locked/opened, SDP offer/answer, ICE candidate, leave-room, peer-left, host-left, join-rejected, and signaling.error.
4. Keep Durable Object state limited to room id, host/guest sockets, browserSessionId/peerId/seat mappings, lobby/locked/closing phase, local player2 occupancy, and WebRTC relay membership checks. Do not add gameplay simulation or authoritative match state.
5. Add focused Vitest coverage for room transitions, validation/rejection paths, SDP/ICE relay, disconnect cleanup, and hibernation reconstruction semantics using a small fake socket/storage harness.
6. Update `docs/setup.md` only for required signaling endpoint/configuration notes, then run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare` or `pnpm validate`.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Cloudflare room signaling under server/cloudflare/signaling. The Worker intercepts /api/signaling, creates a room id for room creation, routes joins by roomId to a per-room Durable Object, and keeps the existing Nuxt Worker handler for all other requests.

RoomSignalingDurableObject intentionally uses Cloudflare WebSocket hibernation via ctx.acceptWebSocket, socket attachments for peer identity reconstruction, and Durable Object storage for short-lived room metadata only. No gameplay simulation, physics, scoring, snapshots, input commands, enemy logic, or authoritative match state were added to Cloudflare.

Validation passed with pnpm validate, including lint, typecheck, Vitest, Nuxt Cloudflare build, and wrangler deploy --dry-run. Wrangler dry-run reported the ROOM_SIGNALING Durable Object binding for RoomSignalingDurableObject.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added a Cloudflare Worker signaling endpoint at `/api/signaling` that creates rooms or joins `/api/signaling?roomId=<roomId>` and routes each room to a `RoomSignalingDurableObject`.
- Implemented canonical protocol v1 validation and signaling behavior for room creation, joins, local player2 occupancy, room lock/open, SDP/ICE relay, leave/disconnect, duplicate joins, room-not-found, host-left, and empty-room cleanup.
- Configured the Durable Object binding/migration in Nuxt's Cloudflare Wrangler config and documented signaling setup plus the hibernation lifecycle choice in `docs/setup.md`.
- Added focused Vitest coverage for room transitions, validation, relay behavior, disconnect cleanup, and hibernation reconstruction semantics.

Verification:
- `pnpm validate` passed: lint, typecheck, test, and Cloudflare build/deploy dry-run all succeeded.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
