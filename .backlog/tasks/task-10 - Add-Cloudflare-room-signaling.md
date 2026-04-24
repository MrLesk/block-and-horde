---
id: TASK-10
title: Add Cloudflare room signaling
status: To Do
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 20:24'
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
- [ ] #1 A Cloudflare Worker WebSocket endpoint supports creating a room and joining an existing room according to the canonical protocol doc.
- [ ] #2 Each active room is coordinated by a Durable Object that tracks the host socket, guest sockets, room metadata, and cleanup when the room empties.
- [ ] #3 The signaling flow relays SDP offers, SDP answers, and ICE candidates between host and guests using the canonical message envelopes.
- [ ] #4 Room signaling handles host disconnect, guest disconnect, duplicate join attempts, room-not-found, host-left, and empty-room cleanup in the way defined by the gameplay and protocol docs.
- [ ] #5 Durable Object WebSocket lifecycle behavior is intentionally handled, including hibernation or non-hibernation choice, restart behavior, socket attachment or reconstruction strategy, and cleanup semantics.
- [ ] #6 Tests cover Durable Object room state transitions, signaling message validation, disconnect cleanup, and lifecycle behavior where the local test environment supports them.
- [ ] #7 No gameplay simulation, physics, combat, or authoritative match state runs in Workers or Durable Objects.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
