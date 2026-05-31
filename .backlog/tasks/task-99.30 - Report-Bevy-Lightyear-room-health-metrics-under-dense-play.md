---
id: TASK-99.30
title: Report Bevy Lightyear room health metrics under dense play
status: Done
assignee:
  - Codex
created_date: '2026-05-31 19:33'
updated_date: '2026-05-31 19:38'
labels: []
dependencies: []
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/protocol.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/bevy-lightyear-transport.ts
  - app/game/bevy-core/bevy-lightyear-gameplay-session.ts
  - app/game/bevy-core/index.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 97000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-created rooms now use the Bevy Lightyear gameplay path, but the Bevy adapter still reports zero/null health metrics for render frame rate, peer count, and outbound traffic. Add diagnostics so dense lobby/playtesting can see whether host render cadence, peer load, and binary room traffic are healthy without reintroducing JSON host snapshots or changing gameplay authority.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy simulation snapshots report render frame rate after online host render frames, peer count, outbound binary traffic rate, and last outbound binary byte size instead of zero/null placeholders.
- [x] #2 Metrics remain diagnostics only: recording frames, peers, and packet bytes does not alter simulation state, inputs, Lightyear payloads, or renderer snapshots.
- [x] #3 Browser-created Bevy Lightyear rooms record binary outbound traffic when host raw-link packets are flushed and continue to send no JSON host.snapshot messages.
- [x] #4 Focused Bevy adapter or Lightyear tests cover render frame rate, peer count, outbound rate/bytes, and entity pressure counts for dense enemies/projectiles/debris.
- [x] #5 Room orchestration tests cover a Bevy Lightyear host with a guest and prove host match health reports peer count, non-null render FPS, nonzero outbound binary traffic after stepping, and no JSON snapshots.
- [x] #6 Canonical docs describe Bevy Lightyear health diagnostics as binary room traffic metrics.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add diagnostics fields to the Bevy simulation adapter for recent render-frame durations, peer count, outbound binary traffic count, and last outbound byte size; feed those values into the existing SimulationSnapshot health metrics while keeping entity pressure counts derived from the Bevy snapshot.
2. Extend the Bevy Lightyear DataChannel bridge/session helpers with a flush method that returns packet count and total byte count, keeping the existing numeric flushOutbound() method for current callers.
3. Record host render-frame elapsed time in HostRoomClient.stepMatch(), and record outbound Lightyear binary flush metrics from HostPeerSession.publishStep() without sending JSON host.snapshot messages on the Bevy path.
4. Add focused tests for Bevy adapter diagnostics, Lightyear flush metrics, and Bevy Lightyear room orchestration health/no-JSON behavior.
5. Update canonical docs so health diagnostics describe binary room traffic for Bevy Lightyear rooms.
6. Run targeted tests first, then full lint/typecheck/Bevy/test/format validation before finalizing and committing TASK-99.30.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation passed: focused vitest suite for Bevy adapter, Bevy Lightyear transport, and multiplayer room orchestration; full `bun run lint`, `bun run typecheck`, `bun run check:game-bevy`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy Lightyear room health diagnostics so browser-created rooms now report live render FPS, peer count, outbound binary traffic cadence, last binary payload size, and existing entity pressure counts through SimulationSnapshot health metrics. Host room stepping records render-frame elapsed time, Lightyear raw-link flushing reports packet and byte counts, and host peer sessions record binary flushes without sending JSON host.snapshot messages on the Bevy path.

Tests cover adapter diagnostics without gameplay mutation, raw-link flush byte metrics, and host/guest Bevy Lightyear room health with no JSON state snapshots. Canonical docs now describe binary Lightyear traffic as the default room health diagnostic for browser-created rooms.

Validation: `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts tests/game-multiplayer-room.test.ts`; `bun run lint`; `bun run typecheck`; `bun run check:game-bevy`; `bun run test`; `bun run format:check`.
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
