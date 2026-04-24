---
id: TASK-18
title: Define the multiplayer protocol contract
status: To Do
assignee: []
created_date: '2026-04-24 20:20'
labels:
  - networking
  - protocol
  - docs
milestone: m-0
dependencies:
  - TASK-1
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 9500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the canonical multiplayer protocol documentation that coordinates Cloudflare signaling, browser WebRTC sessions, host-authored snapshots, guest inputs, and connection lifecycle. The task is documentation and contract work: it should give independent implementation agents a shared message model before signaling, peer sessions, TURN fallback, and multi-client tests are implemented.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A canonical protocol document exists under docs/ and defines room identifiers, peer roles, message envelopes, message versioning, and validation expectations.
- [ ] #2 The protocol document defines Cloudflare signaling messages for room creation, join, SDP offers, SDP answers, ICE candidates, disconnects, duplicate joins, room-not-found, and host-left outcomes.
- [ ] #3 The protocol document defines DataChannel messages for guest input, host snapshots, host gameplay events, readiness, match start, pause, disconnect, reconnect where supported, and match end.
- [ ] #4 The protocol document defines snapshot cadence, event reliability expectations, ordering rules, and what state is authoritative on the host browser.
- [ ] #5 The protocol document explicitly states that Workers and Durable Objects relay signaling only and never own gameplay simulation state.
- [ ] #6 Open questions are recorded only where a protocol decision genuinely depends on unresolved product rules from the gameplay docs.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
