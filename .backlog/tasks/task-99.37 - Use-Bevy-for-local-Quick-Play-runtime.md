---
id: TASK-99.37
title: Use Bevy for local Quick Play runtime
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 20:35'
updated_date: '2026-05-31 20:37'
labels:
  - runtime
  - bevy
  - docs
dependencies: []
references:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/bevy-core/bevy-game-simulation.ts
  - tests/game-runtime.test.ts
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests/game-runtime.test.ts
  - tests/game-local-playable.test.ts
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - .backlog/tasks/task-99.37 - Use-Bevy-for-local-Quick-Play-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 104000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Local `/game` Quick Play still creates the legacy `game-core` simulation even though browser-created rooms now run Bevy gameplay. Switch the local runtime shell to the Bevy simulation adapter so local and online match play consume the Bevy authority bridge, then update canonical stack/runtime docs and tests that assert the local runtime import path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local `/game` runtime shell creates `createBevyGameSimulation(createActiveLocalSimulationConfig())` instead of `createWasmGameSimulation(...)`, without changing ready-room input selection, pause/resume, restart, end, rendering, or audio call sites.
- [x] #2 The Bevy simulation adapter supports the local runtime shell lifecycle used by Quick Play, including start, step, pause, resume, reset, end, snapshot, inspect, and render-frame health metrics.
- [x] #3 Tests that assert local runtime wiring expect the Bevy adapter import/path and focused local playable coverage passes against the Bevy simulation where relevant.
- [x] #4 Canonical stack/runtime docs describe local Quick Play as using the browser-local Bevy gameplay runtime, while online rooms use Bevy plus Lightyear raw links over WebRTC.
- [x] #5 Legacy `game-core` build/test scripts and focused legacy tests are left intact as explicit validation support until removal is handled by a separate task.
- [x] #6 Local validation covers targeted runtime/local tests, lint, typecheck, full tests, formatting, and multi-client smoke if the runtime docs or shared runtime code changed.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Verify the local runtime shell only depends on the shared GameSimulation interface already implemented by the Bevy adapter.
2. Replace the local `/game` simulation factory import/call with `createBevyGameSimulation` while keeping ready-room, render, audio, pause/resume, restart, and input flow unchanged.
3. Update local runtime tests that assert the current import path, and add or retarget focused local playable coverage only where the switch creates a real gap.
4. Update canonical stack/runtime docs so local Quick Play is described as browser-local Bevy gameplay, and online rooms as Bevy plus Lightyear raw links over WebRTC.
5. Run targeted local/runtime tests first, then lint, typecheck, full tests, format check, and multi-client validation before finalizing TASK-99.37.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Switched local `/game` Quick Play from `createWasmGameSimulation` to `createBevyGameSimulation` while keeping the shared `GameSimulation` lifecycle call sites intact. Added focused local playable coverage that runs the canonical local config through the Bevy adapter lifecycle, including start, input stepping, pause/resume, reset, end, snapshot, inspect-compatible health metrics, and dispose.

Updated `docs/stack.md` and `docs/bevy-lightyear-runtime.md` so local Quick Play is described as browser-local Bevy gameplay, while online rooms use Bevy plus Lightyear raw links over WebRTC. Legacy `game-core` scripts/tests were intentionally left in place for validation and future removal work.

Validation passed: `bunx vitest run tests/game-runtime.test.ts tests/game-local-playable.test.ts`; `bun run typecheck`; `bun run lint`; `bun run format:check`; `bun run check:game-bevy`; `bun run test`; `bun run validate:multi-client -- --timeout 70000`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Local Quick Play now creates the Bevy simulation adapter instead of the legacy game-core simulation. The local runtime shell continues to use the shared GameSimulation lifecycle, focused tests cover the Bevy-backed local config, and stack/runtime docs now describe local gameplay as browser-local Bevy with online rooms adding Lightyear over WebRTC.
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
