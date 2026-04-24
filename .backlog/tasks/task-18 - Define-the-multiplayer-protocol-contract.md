---
id: TASK-18
title: Define the multiplayer protocol contract
status: Done
assignee:
  - Worker TASK-18
created_date: '2026-04-24 20:20'
updated_date: '2026-04-24 21:06'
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
  - AGENT-SPAWN-NOTES.md
  - docs/stack.md
  - docs/gameplay.md
  - docs/setup.md
  - docs/protocol.md
priority: high
ordinal: 9500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the canonical multiplayer protocol documentation that coordinates Cloudflare signaling, browser WebRTC sessions, host-authored snapshots, guest inputs, connection lifecycle, and TURN relay configuration. The task is documentation and contract work: it should give independent implementation agents a shared message model before signaling, peer sessions, TURN relay, and multi-client tests are implemented.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A canonical protocol document exists under docs/ and defines room identifiers, peer roles, message envelopes, message versioning, and validation expectations.
- [x] #2 The protocol document defines Cloudflare signaling messages for room creation, join, SDP offers, SDP answers, ICE candidates, disconnects, duplicate joins, room-not-found, and host-left outcomes.
- [x] #3 The protocol document defines DataChannel messages for guest input, host snapshots, host gameplay events, readiness, match start, pause, disconnect, reconnect where supported, and match end.
- [x] #4 The protocol document defines snapshot cadence, event reliability expectations, ordering rules, and what state is authoritative on the host browser.
- [x] #5 The protocol document explicitly states that Workers and Durable Objects relay signaling only and never own gameplay simulation state.
- [x] #6 Open questions are recorded only where a protocol decision genuinely depends on unresolved product rules from the gameplay docs.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context brief: L2 protocol documentation task. Authoritative inputs are AGENTS.md, AGENT-SPAWN-NOTES.md, docs/stack.md, docs/gameplay.md, docs/setup.md, TASK-18, and adjacent TASK-10/TASK-11/TASK-12/TASK-13/TASK-17 consumers. Main risks are accidentally making Cloudflare authoritative or defining unsupported rejoin/spectator behavior.

Implementation plan:
1. Add docs/protocol.md as the canonical current multiplayer protocol contract.
2. Define stable identifiers, host/guest roles, room seat rules, message envelopes, version handling, validation, and rejection semantics.
3. Specify Cloudflare WebSocket signaling messages for create/join, SDP, ICE, disconnects, duplicate joins, room-not-found, host-left, and other gameplay-defined room outcomes without putting simulation state in Durable Objects.
4. Specify WebRTC DataChannel messages for readiness, match start, guest input, host snapshots, host gameplay events, pause/request-pause, disconnect, reconnect unsupported outcome, and match end.
5. Document snapshot cadence, reliability/ordering, authority boundaries, and unsupported reconnect behavior based on docs/gameplay.md.
6. Run pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare or pnpm validate; then update acceptance criteria, DoD, notes, final summary, and mark TASK-18 Done if satisfied.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added docs/protocol.md as the canonical multiplayer protocol contract. It defines protocol version 1 only, room and peer identifiers, host/guest/signaling roles, message envelopes, validation rules, WebSocket signaling messages, DataChannel labels/messages, snapshot cadence, reliability/ordering, host authority, unsupported running-match reconnect, and the explicit Cloudflare no-simulation boundary.

Validation run: git diff --check; pnpm lint; pnpm typecheck; pnpm test; pnpm validate:cloudflare. All passed. validate:cloudflare emitted existing Nuxt/Tailwind sourcemap warnings during build but completed successfully.

Supervisor review follow-up: revised docs/protocol.md to state the accepted version and DataChannel shape directly, without naming rejected implementation patterns. The protocol behavior remains unchanged: protocolVersion 1 is required, unsupported versions/messages are rejected, and valid WebRTC gameplay sessions use exactly bh-control-v1 and bh-state-v1.

Follow-up validation after wording revision: rg scan for project-lead flagged phrasing in docs/protocol.md returned no matches; git diff --check, pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare all passed. validate:cloudflare still emits the existing Nuxt/Tailwind sourcemap warnings and completes successfully.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added docs/protocol.md as the canonical multiplayer protocol contract for room identifiers, peer roles, message envelopes, versioning, validation, signaling, WebRTC DataChannels, lifecycle, snapshot cadence, ordering, reliability, and host authority.
- Defined Cloudflare signaling as relay-only room coordination, including room creation, joins, SDP offer/answer relay, ICE candidates, duplicate join rejection, room-not-found, host-left, local co-op seat occupancy, room lock/open, disconnects, and protocol errors.
- Defined the exact DataChannel labels and messages for lobby readiness/state, match start, guest input, host snapshots, reliable host gameplay events, pause request/state, disconnect intent, and match end. Running-match reconnect is explicitly unsupported per docs/gameplay.md.
- Revised protocol wording after supervisor review so the document states the accepted contract directly: protocolVersion 1 is required, invalid versions/messages are rejected, and valid WebRTC gameplay sessions use exactly bh-control-v1 and bh-state-v1.

Verification:
- rg wording scan of docs/protocol.md passed with no matches for the project-lead flagged phrasing.
- git diff --check passed.
- pnpm lint passed.
- pnpm typecheck passed.
- pnpm test passed: 4 files, 14 tests.
- pnpm validate:cloudflare passed. The build emitted Nuxt/Tailwind sourcemap warnings but completed and Wrangler dry-run succeeded.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
