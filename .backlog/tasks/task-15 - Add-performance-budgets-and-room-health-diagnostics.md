---
id: TASK-15
title: Add performance budgets and room health diagnostics
status: To Do
assignee: []
created_date: '2026-04-24 20:06'
updated_date: '2026-04-24 20:24'
labels:
  - performance
  - game
  - networking
milestone: MVP foundation
dependencies:
  - TASK-9
  - TASK-11
  - TASK-12
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 14000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add runtime diagnostics and practical performance guardrails for host-authoritative rooms. The goal is to keep LAN and online rooms understandable when the host browser, peer count, entity count, or network quality becomes the limiting factor.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The game tracks host simulation health using metrics such as tick duration, render frame rate, dynamic body count, active enemy count, peer count, and outbound snapshot rate.
- [ ] #2 The networking layer tracks peer latency, connection state, snapshot size or send volume, and recent packet or message cadence where available.
- [ ] #3 The host UI can surface overload or connection-health problems in player-friendly language without exposing unnecessary implementation details.
- [ ] #4 The simulation has documented entity, physics, snapshot, and room-size budgets for the first playable version, including what happens when budgets are exceeded.
- [ ] #5 Performance-sensitive systems avoid unbounded gameplay-relevant debris, enemy, projectile, or snapshot growth.
- [ ] #6 Automated tests cover budget enforcement where practical, and manual profiling steps are documented for browser performance checks.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
