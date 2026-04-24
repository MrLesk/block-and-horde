---
id: TASK-11
title: Implement host-authoritative peer sessions
status: Done
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 22:55'
labels:
  - networking
  - webrtc
  - game
milestone: MVP foundation
dependencies:
  - TASK-6
  - TASK-9
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add the browser-side multiplayer session layer using WebRTC DataChannels according to the canonical protocol docs. The host browser should run the authoritative simulation and guests should send input commands, receive host snapshots/events, predict their own player movement where appropriate, and interpolate remote state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser client can create host and guest peer session roles over WebRTC DataChannels according to the canonical protocol doc.
- [x] #2 Guests send input commands to the host, and the host applies those commands through the authoritative simulation core.
- [x] #3 The host sends compact snapshots and important gameplay events to guests at the cadence defined by the protocol doc.
- [x] #4 Guests interpolate host-owned state and reconcile their own predicted movement when host state differs.
- [x] #5 The session layer handles peer join, ready, start, input, snapshot, event, pause, disconnect, and match-end messages according to the canonical protocol doc.
- [x] #6 Tests cover message encoding and decoding, session state transitions, and host or guest protocol behavior without requiring a real remote peer where practical.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, docs/stack.md, docs/protocol.md, docs/simulation.md, and TASK-9 outputs.
2. Add the browser-side host/guest peer session layer for WebRTC DataChannels, keeping signaling and room UI integration out of this task.
3. Define canonical DataChannel message encoding/decoding and role validation for join, ready, start, input, snapshot, event, pause, disconnect, and match-end messages according to docs/protocol.md.
4. Wire host-side guest input application to the authoritative simulation core and guest-side host snapshot/event consumption to interpolation/reconciliation state.
5. Add focused tests with fake peer/DataChannel surfaces where practical; no gameplay simulation moves into Cloudflare code.
6. Update canonical protocol/simulation/stack docs if implementation clarifies current behavior, then run lint, typecheck, tests, and relevant validation before finalization.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replacement worker discovery complete before implementation. L2 context brief: reviewed AGENTS.md instructions from prompt, AGENT-SPAWN-NOTES.md, Backlog overview/execution/finalization guidance, TASK-11 plan, TASK-9 outputs, docs/stack.md, docs/protocol.md, docs/simulation.md, existing app/game/multiplayer/protocol.ts and session.ts, simulation core/types, and nearby simulation/local-playable/protocol tests. Closest patterns are explicit lifecycle APIs, serializable simulation snapshots/events, strict protocol decoding, and fake event-target style tests. The existing untracked session.ts already covers most host/guest behavior; proceeding by preserving it, tightening invalid/wrong-match behavior as needed, and adding focused fake DataChannel session tests.

Implemented and validated TASK-11 session layer. Added fake DataChannel-backed session tests for readiness/start/pause/resume/end transitions, player2-only newer guest input queuing, snapshot cadence and sequence behavior, guest snapshot drop/reconciliation, host event de-duplication, invalid role/seat/room/channel/wrong-match rejection, and the UUID matchId invariant. Validation passed: focused multiplayer tests, lint, typecheck, full test suite, and Cloudflare dry-run validation.

Tightened outbound `match.start.activeSeats` before final handoff. Added `MultiplayerActiveSeats` as the canonical tuple contract (`['player1']` or `['player1', 'player2']`), added HostPeerSession runtime rejection for duplicate/invalid active seats before simulation start or protocol publish, and covered both inbound protocol rejection and outbound host rejection in tests. Re-ran focused multiplayer tests, lint, typecheck, full tests, and Cloudflare dry-run validation successfully.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented the browser-side host-authoritative peer session layer for TASK-11. Added strict DataChannel protocol encoding/decoding for canonical messages and injectable host/guest peer sessions over small DataChannel-like surfaces. Host sessions publish lobby state, match start, pause state, match end, gameplay events, and authoritative snapshots at the canonical 20 Hz cadence; they apply only newer valid player2 guest input through `queueCommand`. Guest sessions send ready/input/pause/leave messages, accept only host-authored messages, drop older snapshots, deduplicate reliable host events by `eventSeq`, and expose interpolation/reconciliation state for rendering.

The session boundary now explicitly enforces that the simulation-owned protocol `matchId` is already a UUID before match start, matching `docs/protocol.md`; it does not silently rewrite or generate fallback ids. The outbound `match.start.activeSeats` contract is narrowed to exactly solo host (`player1`) or host plus guest (`player1`, `player2`), and HostPeerSession rejects duplicate or otherwise invalid active seats before starting the simulation or publishing match state. Invalid role, seat, room, channel, and wrong-match messages close/reject before gameplay side effects. No docs changes were needed because the existing canonical protocol and simulation docs already state the behavior implemented here.

Validation passed: `pnpm test tests/game-multiplayer-protocol.test.ts tests/game-multiplayer-session.test.ts`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare`. Full Vitest passed 15 files / 72 tests. Cloudflare build emitted the existing non-fatal sourcemap and large chunk warnings, then Wrangler dry-run passed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
