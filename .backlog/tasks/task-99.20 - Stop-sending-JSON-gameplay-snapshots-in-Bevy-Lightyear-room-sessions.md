---
id: TASK-99.20
title: Stop sending JSON gameplay snapshots in Bevy Lightyear room sessions
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 18:04'
updated_date: '2026-05-31 18:06'
labels:
  - architecture
  - runtime
  - multiplayer
  - performance
dependencies: []
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/stack.md
modified_files:
  - app/game/multiplayer/session.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 87000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove duplicate JSON `host.snapshot` traffic from room peer sessions that have an attached Bevy Lightyear gameplay transport. Browser-created rooms already use Bevy Lightyear by default, so the state channel should carry gameplay snapshots through Lightyear raw-link packets instead of also serializing and sending ignored JSON snapshots.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host peer sessions with a Bevy Lightyear session do not send JSON `host.snapshot` messages on the state channel during match start, running ticks, pause, or match end.
- [x] #2 Host peer sessions without a Bevy Lightyear session continue to send JSON `host.snapshot` messages for injected non-Bevy room/session tests.
- [x] #3 Bevy Lightyear room tests prove guest render state still advances from binary Lightyear snapshots and that the state channel carries binary packets rather than JSON `host.snapshot` messages.
- [x] #4 Canonical docs describe browser-created room gameplay state as binary Lightyear raw-link packets without duplicate JSON snapshot traffic.
- [x] #5 Validation passes for focused multiplayer room/session coverage plus lint, typecheck, full tests, and format check.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `HostPeerSession.publishSnapshot` so sessions with `bevyLightyearSession` skip JSON `host.snapshot` serialization/sending while still maintaining session status through control messages and Lightyear snapshot flushing.
2. Preserve existing JSON snapshot behavior for sessions without Bevy Lightyear so lower-level session tests and explicitly injected non-Bevy room paths continue to work.
3. Strengthen the focused Bevy Lightyear room test to assert no JSON `host.snapshot` packets are sent on the state channel and that binary packets still drive guest render state.
4. Keep JSON-session coverage intact with existing Bevy-adapter/non-Lightyear tests, adding an explicit assertion if needed.
5. Update canonical protocol/runtime docs to remove any implication of duplicate JSON gameplay snapshots in Bevy Lightyear rooms, then run focused tests and full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Bevy Lightyear host peer sessions now skip JSON `host.snapshot` serialization and sends on the state channel. They still update local snapshot bookkeeping, while non-Lightyear sessions continue using JSON snapshots for explicitly injected room/session paths.

Focused room coverage now proves the non-Lightyear Bevy adapter path still emits JSON `host.snapshot` payloads, while the Bevy Lightyear room path advances guest render state from binary Lightyear packets and sends no JSON `host.snapshot` packets on the state channel. Runtime and protocol docs now state that Bevy Lightyear room sessions do not send duplicate JSON gameplay snapshots.

Validation passed: `bunx vitest run tests/game-multiplayer-room.test.ts`, `bunx vitest run tests/game-multiplayer-room.test.ts tests/game-multiplayer-session.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
