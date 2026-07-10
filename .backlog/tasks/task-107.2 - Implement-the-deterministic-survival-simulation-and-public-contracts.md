---
id: TASK-107.2
title: Implement the deterministic survival simulation and public contracts
status: In Progress
assignee:
  - '@codex'
created_date: '2026-07-10 22:50'
updated_date: '2026-07-10 23:25'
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
- [ ] #1 All ten canonical weapons and tools, four enemy roles, construction rules, revives, Momentum milestones, endless waves, and failure/restart are implemented
- [ ] #2 Snapshots, events, inputs, enums, stable IDs, seeded randomness, and validation match the canonical public contracts
- [ ] #3 Deterministic Rust tests cover combat, placement, navigation, progression, waves, and failure
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Define the exact Rust public contracts and build the deterministic first playable slice.
2. Add multi-fighter health, down/revive, construction, destruction, pickups, and explosions.
3. Complete the arsenal, enemy roles, grid navigation, endless waves, and Team Momentum.
4. Harden the host authority API, snapshot/event cadence, deterministic limits, serialization, and comprehensive acceptance tests.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
