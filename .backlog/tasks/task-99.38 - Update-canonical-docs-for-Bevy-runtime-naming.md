---
id: TASK-99.38
title: Update canonical docs for Bevy runtime naming
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 20:38'
updated_date: '2026-05-31 20:40'
labels:
  - docs
  - runtime
  - bevy
dependencies: []
references:
  - docs/bevy-lightyear-runtime.md
  - .backlog/tasks/task-99.37 - Use-Bevy-for-local-Quick-Play-runtime.md
documentation:
  - docs/protocol.md
  - docs/simulation.md
  - docs/setup.md
  - docs/visual-language.md
  - DEVELOPMENT.md
  - docs/stack.md
modified_files:
  - docs/protocol.md
  - docs/simulation.md
  - docs/setup.md
  - docs/visual-language.md
  - DEVELOPMENT.md
  - .backlog/tasks/task-99.38 - Update-canonical-docs-for-Bevy-runtime-naming.md
parent_task_id: TASK-99
priority: high
ordinal: 105000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
After switching online rooms and local Quick Play to Bevy, several docs still describe the active authority as the legacy `game-core` Rapier runtime. Update those docs to use current Bevy/Rust-WASM authority language while keeping legacy game-core commands documented only as validation support where they still exist.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `docs/protocol.md` describes the active gameplay authority as the Rust/WASM Bevy gameplay runtime rather than the legacy Rust/WASM game core.
- [x] #2 `docs/simulation.md` removes Rapier-specific active-runtime language and describes current Bevy-owned fixed-tick collision, movement, destruction, and enemy steering behavior accurately.
- [x] #3 `docs/setup.md`, `docs/visual-language.md`, and `DEVELOPMENT.md` no longer present `game-core` or Rapier as the current gameplay runtime, while existing game-core scripts remain documented only as legacy validation support if mentioned.
- [x] #4 No player-facing copy or runtime code changes are included in this documentation cleanup.
- [x] #5 Local validation covers docs diff whitespace plus lint/typecheck/tests where required for docs-only changes.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace active-authority `game-core` wording in protocol docs with Bevy/Rust-WASM runtime language.
2. Update simulation physics/collision sections to describe Bevy-owned fixed-tick movement and collision rather than Rapier bodies and sync.
3. Update setup, visual-language, and development docs so Bevy is the current runtime and `game-core` commands are framed as legacy validation support only where they still exist.
4. Run whitespace validation plus the required docs-change validation commands before finalizing TASK-99.38.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Updated remaining canonical/runtime docs so the active authority is described as the Rust/WASM Bevy gameplay runtime instead of the legacy `game-core` Rapier runtime. `docs/protocol.md` now names Bevy as the authority runtime, `docs/simulation.md` describes Bevy-owned fixed-tick ECS collision/movement/destruction instead of Rapier body sync, and setup/visual/development docs no longer present game-core or Rapier as current gameplay.

`DEVELOPMENT.md` keeps `game-core` build/test commands only as legacy validation support while that package still exists. No player-facing copy or runtime code changed in this task.

Validation passed: `bun run format:check`; `bun run lint`; `bun run typecheck`; `bun run test`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Canonical docs now describe the current Bevy/Rust-WASM gameplay authority consistently. Legacy `game-core` wording remains only in development validation commands, where it is explicitly framed as legacy support until removal.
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
