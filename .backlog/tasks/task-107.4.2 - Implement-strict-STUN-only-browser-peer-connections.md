---
id: TASK-107.4.2
title: Implement strict STUN-only browser peer connections
status: Done
assignee: []
created_date: '2026-07-11 13:07'
updated_date: '2026-07-11 14:36'
labels: []
dependencies: []
modified_files:
  - >-
    .backlog/tasks/task-107.4.2 -
    Implement-strict-STUN-only-browser-peer-connections.md
  - app/game/online/contracts.ts
  - app/game/online/direct-peer.ts
  - app/game/online/room-session.ts
  - app/game/online/signaling-client.ts
  - docs/protocol.md
  - tests/online-transport.test.ts
parent_task_id: TASK-107.4
ordinal: 145000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement browser signaling clients and one host RTCPeerConnection per guest with the exact reliable control and unreliable state DataChannels, direct Cloudflare STUN candidates only, lifecycle validation, and the canonical unsupported-network deadline and retry.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every guest connection creates exactly bh-control-v1 and bh-state-v1 with the canonical reliability settings and STUN-only ICE configuration
- [x] #2 Both remote descriptions start one 20-second deadline; failed or timed-out direct setup closes fresh peer/signaling state and produces network-not-supported locally
- [x] #3 Signaling and control envelopes reject unknown, stale, malformed, oversized, or unauthorized traffic before side effects
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Add strict browser signaling contracts, a tested WebSocket client, one direct peer wrapper that owns the exact two DataChannels and deadline, and a host/guest room session that relays SDP and ICE without carrying gameplay through Cloudflare.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented strict STUN-only browser signaling and direct peer sessions with one host-owned connection per guest, the exact reliable control and unreliable binary state channels, 20-second setup deadlines, fresh create/join/resume sockets, guest membership cleanup before unsupported-network outcomes, direction-aware exact control validation, per-peer negotiation cancellation, channel failure detection, and host-side peer isolation. Verified lint, app and Worker typechecks, Rust check, 113 Rust tests, 31 app tests, 9 Cloudflare tests, formatting, diff checks, and independent review approval.

Follow-up review hardened retired-peer signaling isolation and exact Rust u64, u32, u16, and f32 wire bounds; the full test suite and final review pass.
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
