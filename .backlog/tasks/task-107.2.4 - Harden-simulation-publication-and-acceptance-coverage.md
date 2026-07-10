---
id: TASK-107.2.4
title: Harden simulation publication and acceptance coverage
status: To Do
assignee: []
created_date: '2026-07-10 23:25'
labels: []
dependencies: []
parent_task_id: TASK-107.2
ordinal: 139000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Finish host authority lifecycle and publication APIs, ordered events, complete 20 Hz snapshots, strict decoding/authorization/stale-input handling, deterministic entity and payload caps, web bridge exports, and a comprehensive native plus WASM-facing acceptance suite.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Host lifecycle, inputs, snapshots, events, pause, results, restart, add/remove fighter, and deterministic caps have focused public APIs
- [ ] #2 Unknown fields and enums, invalid values, unauthorized sender IDs, and stale sequences are rejected before mutation
- [ ] #3 Native and browser-facing tests prove deterministic replays and complete public serialization without a compatibility adapter
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
