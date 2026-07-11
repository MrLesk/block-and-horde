---
id: TASK-107.2
title: Implement the deterministic survival simulation and public contracts
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 22:50'
updated_date: '2026-07-11 10:48'
labels: []
dependencies: []
parent_task_id: TASK-107
ordinal: 131000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the authoritative 60 Hz Rust simulation and 20 Hz snapshot contracts for players, collision, weapons, construction, navigation, enemies, waves, revives, Momentum, pickups, failure, and restart. Keep definitions centralized and presentation state separate.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All ten canonical weapons and tools, four enemy roles, construction rules, revives, Momentum milestones, endless waves, and failure/restart are implemented
- [x] #2 Snapshots, events, inputs, enums, stable IDs, seeded randomness, and validation match the canonical public contracts
- [x] #3 Deterministic Rust tests cover combat, placement, navigation, progression, waves, and failure
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Define the exact Rust public contracts and build the deterministic first playable slice.
2. Add multi-fighter health, down/revive, construction, destruction, pickups, and explosions.
3. Complete the arsenal, enemy roles, grid navigation, endless waves, and Team Momentum.
4. Harden the host authority API, snapshot/event cadence, deterministic limits, serialization, and comprehensive acceptance tests.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completed through TASK-107.2.1–TASK-107.2.4. The authoritative one-crate Rust/Bevy simulation now covers all canonical weapons, tools, enemy roles, navigation, endless waves, Team Momentum, revives, construction, deterministic caps, strict codecs, full lifecycle output, and the direct WASM boundary. Final validation passed with 101 Rust tests, 4 app tests, strict Clippy, release WASM, Cloudflare dry-run, Worker smoke, formatting, and diff checks. The supported 100-peer production-valid binary snapshot fixture encodes to 69,254 bytes under the 2 MiB state-packet limit.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Delivered the complete deterministic 60 Hz host-authority simulation and 20 Hz public contract. All ten items, four enemy roles, live defenses, revives, pickups, explosions, navigation, endless waves, Momentum progression, failure/restart, strict state codecs, operational caps, and browser lifecycle exports are implemented and independently reviewed.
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
