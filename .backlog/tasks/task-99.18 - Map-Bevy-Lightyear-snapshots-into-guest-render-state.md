---
id: TASK-99.18
title: Map Bevy Lightyear snapshots into guest render state
status: Done
assignee: []
created_date: '2026-05-31 17:52'
updated_date: '2026-05-31 17:57'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/index.ts
  - app/game/multiplayer/session.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 85000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Let Bevy Lightyear room guests consume host-authored Bevy snapshots as the renderer-facing gameplay state. This removes the remaining JSON `host.snapshot` dependency from the Bevy room mode while keeping the existing renderer contract and host-browser authority.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 In Bevy Lightyear room mode, guest sessions map drained Bevy snapshots into `GuestRenderState.currentSnapshot` and reconciliation state.
- [x] #2 In Bevy Lightyear room mode, guest input acknowledgement comes from Bevy snapshot `last_input_seq`, clearing pending inputs once the host applies them.
- [x] #3 In Bevy Lightyear room mode, JSON `host.snapshot` messages no longer overwrite the guest render source.
- [x] #4 The shared Bevy snapshot adapter remains the canonical path for converting Bevy snapshots into the renderer-facing simulation snapshot contract.
- [x] #5 Focused tests prove raw Lightyear snapshots drive guest render state without relying on JSON snapshot cadence, and docs describe the current transport/render source accurately.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Refactor the Bevy TypeScript adapter so the Bevy snapshot-to-SimulationSnapshot mapper is exported and reused by both the `GameSimulation` adapter and room guest snapshot handling.
2. In `GuestPeerSession`, drain Bevy Lightyear snapshots into renderer-facing host snapshots, advance previous/current render state, update reconciliation from Bevy `last_input_seq`, and keep a local Bevy simulation snapshot for velocity continuity.
3. Ignore JSON `host.snapshot` bodies for guest render state when a Bevy Lightyear session is attached, so the Bevy room mode has one gameplay snapshot source.
4. Update focused multiplayer room tests to assert Bevy raw snapshots drive guest render and pending input acknowledgement.
5. Update canonical Bevy/Lightyear protocol docs, then run focused and full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Exported the shared Bevy snapshot-to-SimulationSnapshot mapper and reused it from both the Bevy simulation adapter and Bevy Lightyear guest render path. Guest peer sessions now drain Lightyear `GameplaySnapshot` messages into renderer-facing host snapshots, preserve previous/current render state for interpolation, reconcile pending input from Bevy `last_input_seq`, and ignore JSON `host.snapshot` bodies while a Bevy Lightyear session is attached. Updated focused multiplayer room coverage and canonical Bevy/Lightyear docs. Validation passed: `bunx vitest run tests/game-multiplayer-room.test.ts -t "Bevy Lightyear"`, `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
