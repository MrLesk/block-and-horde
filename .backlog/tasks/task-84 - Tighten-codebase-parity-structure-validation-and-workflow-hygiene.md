---
id: TASK-84
title: 'Tighten codebase parity, structure, validation, and workflow hygiene'
status: Done
assignee:
  - '@codex'
created_date: '2026-05-12 06:11'
updated_date: '2026-05-12 06:27'
labels:
  - cleanup
  - architecture
  - wasm
  - tooling
  - docs
dependencies: []
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - DEVELOPMENT.md
  - AGENTS.md
modified_files:
  - .gitignore
  - AGENTS.md
  - DEVELOPMENT.md
  - app/game/core/generated/block_and_horde_core.d.ts
  - app/game/core/generated/block_and_horde_core.js
  - app/game/core/generated/block_and_horde_core_bg.wasm
  - app/game/core/generated/block_and_horde_core_bg.wasm.d.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/render-math.ts
  - app/game/rendering/three-materials.ts
  - app/game/rendering/three-renderer.ts
  - app/game/runtime/local-playable-match.ts
  - app/game/simulation-core/types.ts
  - app/game/simulation-core/wasm-game-simulation.ts
  - game-core/src/constants.rs
  - game-core/src/enemies.rs
  - game-core/src/geometry.rs
  - game-core/src/lib.rs
  - game-core/src/physics.rs
  - game-core/src/projectiles.rs
  - game-core/src/revives.rs
  - game-core/src/simulation.rs
  - game-core/src/state.rs
  - game-core/src/tests.rs
  - package.json
  - tests/game-simulation-wasm.test.ts
priority: high
ordinal: 54000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bring the current implementation closer to the canonical docs and codebase working rules after the first Rust/WASM and Three.js cutovers. The work should address concrete gaps found in the codebase: Rust/WASM gameplay API and documented behavior parity, oversized renderer/module structure, local playable setup naming/data shape, validation command coverage, and repository workflow hygiene. AGENTS.md must remain the home for agent instructions; DEVELOPMENT.md should stay contributor-facing and avoid agent-specific policy.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Rust/WASM gameplay authority supports the documented entity registration/removal surface and closes the highest-impact gameplay parity gaps found during implementation, with tests covering the new behavior.
- [x] #2 Renderer and frame-building code are split along native boundaries without changing rendering behavior or preserving obsolete renderer concepts.
- [x] #3 Local playable match setup uses canonical naming and clearer data organization, with tests still covering local playable behavior.
- [x] #4 Validation scripts expose a stricter full local validation path that matches documented required checks, including formatting/diff hygiene where practical.
- [x] #5 AGENTS.md and DEVELOPMENT.md no longer conflict on commit/agent workflow; agent-specific instructions live in AGENTS.md and contributor-facing instructions remain in DEVELOPMENT.md.
- [x] #6 Repository hygiene ignores local Codex/editor artifacts and does not leave newly generated or unrelated files staged.
- [x] #7 Relevant lint, typecheck, Rust tests, Vitest tests, and available validation commands pass or any limitation is explicitly recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Delegate AGENTS.md/DEVELOPMENT.md cleanup to a worker subagent with ownership limited to those files. The subagent should move agent-specific workflow policy out of DEVELOPMENT.md, resolve the commit/push contradiction in favor of AGENTS.md, keep DEVELOPMENT.md contributor-facing, and report changed files.
2. In the main thread, close the highest-impact Rust/WASM gameplay parity gaps that are small enough for this cleanup pass: entity registration/removal across canonical entity kinds, documented revive state/behavior, grenade fuse/explosion behavior, crate debris/barrel explosion effects where feasible, and tests that exercise those behaviors through the WASM bridge and Rust core.
3. Split the renderer/frame code along existing boundaries without behavior changes: extract material/scene construction and frame effect/interpolation helpers only where the split is mechanical and covered by existing rendering tests.
4. Clean local playable setup naming/data organization by replacing legacy naming and grouping arena/player setup data in a clearer canonical structure, preserving runtime behavior.
5. Align validation tooling and repository hygiene: add a stricter full validation script that includes lint, typecheck, tests, Cloudflare validation, Worker smoke, and diff/format hygiene where practical; update .gitignore for local Codex/editor artifacts.
6. Run targeted tests after each changed subsystem, then run lint, typecheck, Rust tests, Vitest tests, full validation where available, and git diff --check.
7. Update Backlog acceptance criteria/notes/final summary, stage only task-related files, commit using `TASK-84 - Tighten codebase parity, structure, validation, and workflow hygiene`, and push to origin/main.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Delegated AGENTS.md/DEVELOPMENT.md cleanup to subagent Bohr; that docs-only cleanup was committed and pushed as bcc362b before the remaining implementation work.

Implemented Rust/WASM entity registration/removal parity for player, enemy, arena-object, projectile, and pickup surfaces; added revive state/events, grenade fuse/explosion behavior, barrel/crate effects, and dynamic gameplay debris with Rust and WASM bridge coverage.

Split Three.js material helpers and render math helpers into dedicated rendering modules while preserving renderer behavior under existing tests.

Renamed local playable spawn data away from legacy language and extracted arena object setup into a focused factory.

Added validate:full and format:check scripts, made validate run the full local path, and ignored local Codex/editor artifacts.

Full validation passed with bun run validate. Existing build warnings remain from Nuxt/Tailwind sourcemaps, Vite node:fs/promises externalization in the WASM loader, and Rollup chunk size; command exited 0.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the cleanup/parity pass. AGENTS.md and DEVELOPMENT.md are separated by audience, Rust/WASM authority APIs now cover the canonical entity kinds, revive and grenade/debris behavior are implemented with tests, rendering helpers are split into focused modules, local playable setup naming/data shape is cleaner, and validation now runs the full lint/typecheck/build/test/Cloudflare/smoke/format path. Verified with `bun run validate`, including 12 Rust tests and 126 Vitest tests.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
