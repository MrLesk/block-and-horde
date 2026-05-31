---
id: TASK-99.19
title: Use Bevy Lightyear for browser-created rooms by default
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 18:00'
updated_date: '2026-05-31 18:03'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/stack.md
modified_files:
  - app/game/multiplayer/room.ts
  - tests/game-multiplayer-room.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
  - docs/stack.md
parent_task_id: TASK-99
priority: high
ordinal: 86000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the live browser room entrypoint create Bevy Lightyear host simulations and guest gameplay sessions without fixture/test injection. This moves the playable host/invite room path onto the Bevy Lightyear transport while keeping the existing room client APIs and renderer contract unchanged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `createBrowserRoomEnvironment` provides a Bevy Lightyear simulation factory for hosts and a Bevy Lightyear gameplay factory for guests by default.
- [x] #2 Live host and invite pages keep using `createBrowserRoomEnvironment`, so normal browser-created rooms use Bevy Lightyear without route-specific injection.
- [x] #3 Focused tests prove the browser room environment creates a Bevy Lightyear host simulation and guest gameplay session, while existing test/custom environments can still inject explicit factories for isolated coverage.
- [x] #4 Canonical docs describe browser-created rooms as Bevy Lightyear gameplay rooms and no longer describe the browser room path as JSON-gameplay-first.
- [x] #5 Validation passes for focused multiplayer room coverage plus lint, typecheck, full tests, and format check.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `app/game/multiplayer/room.ts` so `createBrowserRoomEnvironment` supplies `createBevyLightyearGameSimulation` for host simulation creation and `createWasmBevyGameplay({ lightyear: true })` for guest gameplay creation.
2. Keep the lower-level `MultiplayerRoomEnvironment` injection hooks intact so existing focused tests can still exercise non-default simulation paths explicitly.
3. Add focused multiplayer room coverage that builds a browser environment, creates the default host simulation and guest Lightyear gameplay, and verifies both are Bevy Lightyear-capable.
4. Update `docs/bevy-lightyear-runtime.md` and `docs/protocol.md` to state that browser-created rooms use Bevy Lightyear gameplay by default while the remaining JSON session helpers are non-default construction paths.
5. Run focused multiplayer room tests, then lint, typecheck, full tests, and format check before finalizing and committing only TASK-99.19 files.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Browser-created room environments now provide Bevy Lightyear factories by default: hosts receive `createBevyLightyearGameSimulation`, and guests receive `createWasmBevyGameplay({ lightyear: true })`. The live host and invite pages already build clients through `createBrowserRoomEnvironment`, so normal browser-created rooms now enter the Bevy Lightyear gameplay path without route-specific injection while the lower-level environment hooks remain available for isolated tests.

Focused multiplayer room coverage now verifies that a browser room environment creates a Bevy Lightyear-capable host simulation and guest gameplay runtime. Canonical runtime/protocol/stack docs now describe browser-created rooms as Bevy Lightyear gameplay rooms and state-channel gameplay as Lightyear raw-link packets rather than JSON-gameplay-first.

Validation passed: `bunx vitest run tests/game-multiplayer-room.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
