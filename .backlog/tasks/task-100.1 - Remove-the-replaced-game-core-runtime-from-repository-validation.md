---
id: TASK-100.1
title: Remove the replaced game-core runtime from repository validation
status: Done
assignee:
  - Codex
created_date: '2026-05-31 21:31'
updated_date: '2026-05-31 21:55'
labels:
  - architecture
  - runtime
  - validation
dependencies: []
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
  - DEVELOPMENT.md
modified_files:
  - package.json
  - DEVELOPMENT.md
  - docs/setup.md
  - app/game/simulation-core/index.ts
  - app/game/simulation-core/wasm-game-simulation.ts
  - app/game/core/generated
  - game-core
  - scripts/build-game-core.mjs
  - scripts/smoke-cloudflare-worker.mjs
  - scripts/multi-client-smoke.mjs
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/multiplayer/room.ts
  - tests/bootstrap.test.ts
  - tests/game-local-playable.test.ts
  - tests/game-multiplayer-session.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-performance.test.ts
  - tests/game-physics.test.ts
  - tests/game-simulation-wasm.test.ts
parent_task_id: TASK-100
priority: high
ordinal: 108000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove the obsolete gameplay runtime path so the repository builds, tests, documents, and validates the Bevy gameplay runtime as the only current browser gameplay authority. Keep shared TypeScript simulation contracts only where the Bevy bridge and presentation layers still use them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Build, test, format, and full-validation scripts no longer build or test the replaced gameplay runtime.
- [x] #2 Generated browser files and source files for the replaced runtime are removed when no current code imports them.
- [x] #3 Tests that existed only to validate the replaced runtime are removed or rewritten against the Bevy runtime when their coverage is still relevant.
- [x] #4 Bootstrap and development documentation name Bevy as the only current gameplay runtime validation target.
- [x] #5 A repository search shows no remaining current-runtime references to the replaced gameplay runtime outside historical task records or archived artifacts.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `package.json` scripts so Bevy is the only Rust/WASM gameplay runtime built, checked, formatted, and tested by current validation.
2. Remove `scripts/build-game-core.mjs`, generated `app/game/core` files, the `app/game/simulation-core/wasm-game-simulation.ts` bridge, and the `game-core` crate after confirming current app code no longer imports them.
3. Keep the shared `GameSimulation` TypeScript interface in `app/game/simulation-core/types.ts` for the Bevy adapter and room/runtime shells, but stop exporting the removed legacy factory.
4. Delete or rewrite tests that only validate the removed runtime; preserve still-relevant local-playable/session coverage by using Bevy-backed factories where practical.
5. Update `tests/bootstrap.test.ts` and `DEVELOPMENT.md` to reflect Bevy-only runtime validation.
6. Run targeted searches plus lint, typecheck, Bevy checks/tests, Vitest tests, format check, and relevant validation scripts before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed the replaced `game-core` runtime from current build, test, format, and validation scripts. Deleted the legacy Rust crate, generated browser files, build script, WASM bridge, and tests that only validated that runtime.

Kept the shared TypeScript `GameSimulation` contract for Bevy-facing runtime code, moved relevant local-playable and multiplayer-session coverage to Bevy-backed factories, and fixed Bevy manual `end()` snapshots so run results stay available.

While making the multi-client smoke a required validation gate, tightened the harness around current room behavior, Cloudflare smoke copy, headless Chrome throttling, and guest lobby-control resend behavior so early input selection is not dropped before the guest peer reaches lobby state.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Repository validation now builds and tests the Bevy Rust/WASM gameplay runtime only. The obsolete `game-core` crate, generated browser bridge, build script, and runtime-only tests were removed, while shared TypeScript simulation types remain for Bevy adapters and presentation code.

Updated development/bootstrap docs and scripts so full validation includes lint, typecheck, Bevy build/tests, Vitest, Cloudflare dry-run/smoke, multi-client smoke, and format/diff checks. Added coverage for the guest input-selection race found by the browser smoke and adjusted the smoke harness to validate responsive multi-client gameplay without depending on the removed runtime.

Validation passed: `bun run validate`.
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
