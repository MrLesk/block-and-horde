---
id: TASK-100.3
title: Codify the room client and fighter model
status: To Do
assignee:
  - Codex
created_date: '2026-05-31 21:31'
labels:
  - architecture
  - lobby
  - multiplayer
dependencies:
  - TASK-100.2
documentation:
  - docs/protocol.md
  - docs/gameplay.md
parent_task_id: TASK-100
priority: high
ordinal: 110000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the room model explicit in code and documentation: connected browser clients expose available local inputs, accepted fighters occupy an ordered roster, and the host browser owns authority for the match.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Room documentation separates connected clients, available local inputs, active fighters, and host authority as first-class terms.
- [ ] #2 Runtime-facing room snapshot types and tests reflect ordered fighters instead of product-facing local-vs-online player categories.
- [ ] #3 Lobby copy remains actor-facing and does not expose transport or internal room implementation details.
- [ ] #4 Roster tests prove fighters keep their position until leaving and later fighters shift forward after a leave.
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
