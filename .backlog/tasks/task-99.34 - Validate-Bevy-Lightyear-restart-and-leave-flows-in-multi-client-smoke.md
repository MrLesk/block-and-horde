---
id: TASK-99.34
title: Validate Bevy Lightyear restart and leave flows in multi-client smoke
status: Done
assignee:
  - Codex
created_date: '2026-05-31 20:01'
updated_date: '2026-05-31 20:12'
labels: []
dependencies: []
documentation:
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/gameplay.md
modified_files:
  - scripts/multi-client-smoke.mjs
  - app/game/multiplayer/session.ts
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
  - >-
    .backlog/tasks/task-99.34 -
    Validate-Bevy-Lightyear-restart-and-leave-flows-in-multi-client-smoke.md
parent_task_id: TASK-99
priority: high
ordinal: 101000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The migrated browser room path needs lifecycle proof after gameplay starts. Extend the opt-in multi-client smoke so the same host and guest that proved Bevy Lightyear binary gameplay and sustained movement can restart from the running arena back to the lobby, keep the room usable, and handle a guest leaving without corrupting the roster or room state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 From a running Bevy Lightyear host and guest arena, the harness triggers the host pause and restart controls through the visible HUD without directly calling app internals.
- [x] #2 After restart, both host and guest return to their lobby views for the same room instead of staying in the arena or navigating away.
- [x] #3 The restarted lobby still shows the existing selected fighters in sequential roster order and the host can start another match without creating a new room code.
- [x] #4 The harness verifies the second match reaches the running arena and still uses binary `bh-state-v1` traffic with no JSON `host.snapshot` gameplay state on the Bevy state channel.
- [x] #5 After returning to the lobby again, the harness has the guest leave through the visible lobby control and verifies the host roster removes the online fighter while preserving the host room state.
- [x] #6 Failure diagnostics include the smoke instrumentation summary for restart and leave-flow failures.
- [x] #7 Setup or runtime docs describe that multi-client validation covers restart-to-lobby, second start, and guest leave after the Bevy Lightyear gameplay path.
- [x] #8 Local validation covers script syntax/help, standard app validation commands, and the self-contained multi-client smoke path.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `scripts/multi-client-smoke.mjs` with a helper that records the current host room code, drives visible HUD controls (`Pause`, then `Restart`), and waits for both pages to return to `Host lobby`/`Guest lobby` for the same invite room.
2. Assert the restarted lobby preserves selected fighters in sequential roster order and that the host can start a second match without a new room code.
3. After the second match reaches Wave 1, reuse the existing binary Bevy Lightyear traffic assertion and render-loop assertion to prove the restarted room still uses the migrated gameplay path.
4. Restart back to the lobby again, click the guest visible `Leave Room` control, and assert the guest navigates home while the host room remains open and removes the online fighter.
5. Add restart/leave diagnostics to the same page diagnostics path, and keep failure output compact.
6. Update `docs/setup.md` and `docs/bevy-lightyear-runtime.md` to describe restart-to-lobby, second start, and guest leave coverage.
7. Validate with script syntax/help, lint, typecheck, Bevy check, tests, format, and the self-contained multi-client smoke before finalizing and committing TASK-99.34.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented restart-to-lobby, second-start, and guest-leave coverage in the self-contained multi-client smoke. The harness now drives visible Pause/Restart/Leave Room controls, verifies host and guest return to their lobbies for the same room, confirms selected fighters remain sequential, starts a second match with additional binary `bh-state-v1` traffic and no JSON `host.snapshot`, then verifies guest leave removes the online fighter while preserving the host lobby. Fixed Bevy guest pause rendering by applying `match.pause-state` to the current guest render snapshot phase immediately, so guests see the paused HUD even when no new binary gameplay snapshot is emitted while paused.

Validation passed: `node --check scripts/multi-client-smoke.mjs`; `bun scripts/multi-client-smoke.mjs --help`; `bun run validate:multi-client -- --timeout 70000`; `bun run lint`; `bun run typecheck`; `bun run check:game-bevy`; `bun run test`; `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Multi-client smoke now validates the Bevy Lightyear room lifecycle after gameplay start: restart to the same lobby, second match start over binary state traffic, and guest leave from the restarted lobby. The Bevy guest session also updates its current render snapshot phase on `match.pause-state`, making the paused HUD visible without waiting for another binary gameplay snapshot.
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
