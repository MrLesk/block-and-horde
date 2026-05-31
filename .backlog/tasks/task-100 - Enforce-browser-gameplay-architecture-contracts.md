---
id: TASK-100
title: Enforce browser gameplay architecture contracts
status: Done
assignee:
  - Codex
created_date: '2026-05-31 21:31'
updated_date: '2026-06-01 00:34'
labels:
  - architecture
  - runtime
  - multiplayer
  - documentation
dependencies: []
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
priority: high
ordinal: 107000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Align the current repository with the intended architecture: Rust/WASM Bevy owns gameplay, PixiJS is presentation-only, rooms are modeled around connected clients and ordered fighters, WebRTC rooms use Lightyear gameplay state by default, prediction/interpolation are explicit protocol contracts, legacy runtime paths are removed, multi-client validation is a required gate, and canonical docs match those boundaries.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The repository has no build, test, or app runtime path for the replaced legacy gameplay runtime.
- [x] #2 PixiJS rendering code is documented and tested as presentation-only: it consumes snapshots/events and does not own gameplay rules, collision, entity lifecycle, or authoritative state.
- [x] #3 Room documentation and runtime-facing types use one room model built from connected clients, fighters, local inputs available per client, and host authority instead of a product-facing local-vs-online player split.
- [x] #4 Browser-created room gameplay traffic has one canonical Lightyear/raw-link state path; JSON gameplay state is not presented as a supported runtime alternative.
- [x] #5 Snapshot, prediction, interpolation, reconciliation, and diagnostics fields are explicit enough for host and guest smoothness validation.
- [x] #6 Required validation includes lint, typecheck, Rust/WASM Bevy checks/tests, Vitest tests, formatting/diff checks, and the multi-client smoke path.
- [x] #7 Canonical docs describe the architecture as current truth without migration notes, stale renderer names, legacy runtime carve-outs, or internal planning language.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Remove the replaced `game-core` runtime path from builds, tests, generated browser files, and current validation docs.
2. Tighten room peer sessions so Bevy Lightyear raw-link state is the only current browser-room gameplay state path.
3. Codify the room domain model around connected clients, available local inputs, ordered fighters, and host authority.
4. Enforce PixiJS as presentation-only through docs and architecture tests so renderer code consumes snapshots/events and never owns gameplay rules.
5. Close the parent only after repository searches and validation prove no stale runtime, renderer, room, networking, prediction, or validation contract remains.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-100.1 removed the replaced `game-core` runtime from current builds, tests, docs, and validation. Full validation now includes the multi-client smoke path and passed with `bun run validate`. Remaining child tasks cover the Lightyear-only state contract, room model documentation/types, and Pixi presentation-only boundary.

TASK-100.2 made Bevy Lightyear raw-link traffic the only current browser-room gameplay state path, removed JSON gameplay message types from the multiplayer protocol surface, and updated protocol/runtime docs and smoke checks accordingly.

TASK-100.3 made the room snapshot and lobby control contract use ordered fighters, documented connected clients / available local inputs / active fighters / host authority, and added roster tests for stable fighter positions and shift-forward behavior after leave.

TASK-100.4 updated canonical docs to name PixiJS as the current presentation renderer and Bevy as gameplay authority, added presentation-boundary architecture tests, and covered renderer interpolation as snapshot-derived presentation.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The browser gameplay architecture contract is enforced end to end: Bevy/Rust WASM owns gameplay authority, PixiJS and Vue presentation surfaces consume snapshots/events, browser rooms use the Lightyear raw-link state path, lobby room state uses ordered fighters, and validation includes lint, typecheck, tests, format/diff checks, and multi-client smoke.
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
