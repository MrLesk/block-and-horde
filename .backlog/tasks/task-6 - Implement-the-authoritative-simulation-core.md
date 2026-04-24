---
id: TASK-6
title: Implement the authoritative simulation core
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - game
  - simulation
  - testing
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
  - TASK-5
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the fixed-tick simulation kernel and data contracts that the host browser will run authoritatively. This task should establish the simulation clock, command queue, entity registry, state snapshots, and lifecycle APIs without implementing the full combat loop, enemy wave design, or production physics behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A fixed-tick simulation loop updates canonical game state without depending on render frame timing.
- [ ] #2 The simulation exposes data contracts for players, enemies, arena objects, projectiles, pickups, match lifecycle, input commands, snapshots, and gameplay events without binding those contracts to Pixi display objects.
- [ ] #3 The simulation accepts player input commands as data and produces updated state suitable for rendering, physics integration, and network snapshotting.
- [ ] #4 The simulation can be initialized, stepped, paused, resumed, reset, and inspected through explicit APIs.
- [ ] #5 Repeatable unit tests cover tick progression, command application, entity registration or removal, lifecycle transitions, and snapshot generation.
- [ ] #6 The implementation does not introduce WebRTC, signaling, Cloudflare Worker, lobby UI, full weapon behavior, full enemy waves, or production destruction behavior.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
