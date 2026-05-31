---
id: TASK-99.1
title: Prove Bevy Lightyear browser gameplay slice
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:04'
updated_date: '2026-05-31 15:11'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - 'https://bevyengine.org/'
  - 'https://github.com/cBournhonesque/lightyear'
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - .gitignore
  - DEVELOPMENT.md
  - package.json
  - docs/bevy-lightyear-runtime.md
  - game-bevy/Cargo.toml
  - game-bevy/Cargo.lock
  - game-bevy/src/lib.rs
parent_task_id: TASK-99
priority: high
ordinal: 68000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the first isolated migration slice that proves the Bevy and Lightyear approach in this repository before the live match runtime is replaced. The slice should focus on the problem that triggered the migration: smooth host and guest movement plus shooting/projectile behavior in browser clients while preserving the host-browser-authoritative topology.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A repository-contained Bevy and Lightyear prototype or spike builds locally without replacing the current production match runtime.
- [x] #2 The slice models host-owned gameplay state with guest-controlled player input, zombie movement, shooting, and projectiles at a fixed tick boundary.
- [x] #3 The slice records whether the current WebRTC browser topology can be used directly with Lightyear, needs a custom Lightyear transport bridge, or requires a transport decision before full migration.
- [x] #4 Validation commands for the slice are documented and pass, or any blocker is captured with the exact command output and next action.
- [x] #5 The parent migration task has notes that summarize the technical result and the next migration step.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add an isolated `game-bevy` Rust crate beside the existing `game-core` crate so the current production Pixi/Rapier runtime is not replaced during the first migration slice.
2. Pin Bevy to the Lightyear-compatible 0.18 line and Lightyear to 0.26.4, matching the current Lightyear docs.rs crate and its Bevy 0.18 lockfile.
3. Implement a headless Bevy ECS gameplay slice with fixed-tick systems for host-owned player state, guest input samples, zombie pursuit, weapon cooldowns, firing, and projectile travel.
4. Wire Lightyear client/server plugins at the app boundary to verify the dependency/API surface compiles in this repository before browser integration.
5. Add focused Rust tests for movement, zombie pursuit, shooting/projectile advancement, and app/plugin construction.
6. Document validation commands and the transport finding: current WebRTC DataChannels are not a direct built-in Lightyear IO layer, so full migration needs a raw-connection/custom transport bridge or a deliberate room-transport change.
7. Run formatting, the new crate tests/checks, and existing repo validation commands that are practical before committing TASK-99.1 with its Backlog files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User approved starting the Bevy + Lightyear migration. This task is the first concrete migration slice, not the full runtime replacement.

Validation passed: `bun run check:game-bevy`, `bun run test:game-bevy`, `bun run lint`, `bun run typecheck`, `bun run test`, `bun run format:check`, and `bun run build:game-core`. Lightyear 0.26.4 resolves `fixed` to 1.31.0 by default, which requires Rust 1.93, so `game-bevy` pins `fixed = 1.30.0` to keep the crate compatible with the repo toolchain.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added `game-bevy`, an isolated Bevy ECS + Lightyear 0.26.4 runtime slice that builds beside the existing production `game-core` path. The slice models host-owned fixed-tick gameplay for host-local and guest-controlled players, latest input sequencing, zombie pursuit, weapon cooldowns, firing, and projectile travel, with tests proving those mechanics and Lightyear client/server plugin construction.

Documented the transport finding in `docs/bevy-lightyear-runtime.md`: the current WebRTC DataChannel pair is not a built-in Lightyear browser IO layer, so full migration needs either a raw-connection/custom transport bridge over the current DataChannels or a deliberate move to a supported browser transport while preserving host-browser authority.

Validation passed: `bun run check:game-bevy`, `bun run test:game-bevy`, `bun run lint`, `bun run typecheck`, `bun run test`, `bun run format:check`, and `bun run build:game-core`.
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
