---
id: TASK-1
title: Define the playable game rules
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - product
  - docs
  - gameplay
milestone: MVP foundation
dependencies: []
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the canonical product rules for Block & Horde's first playable version. The task should turn the current stack decision into concrete gameplay rules that future implementation tasks can follow without relying on prior conversation context. Capture the player roles, room lifecycle, arena rules, combat loop, enemy behavior, scoring/progression, failure states, and any unresolved product questions in docs under docs/. Keep docs written as current product truth, not as a roadmap or history.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Canonical gameplay documentation exists under docs/ and describes the first playable room experience end to end.
- [ ] #2 The documentation defines host and guest player responsibilities using player-facing language where relevant.
- [ ] #3 The documentation defines the room lifecycle from create/invite/join through match start, in-game play, pause/disconnect, and match end.
- [ ] #4 The documentation defines the core combat loop, including movement, aiming, weapons, enemies, waves, damage, pickups, breakables, and win/loss or survival rules.
- [ ] #5 Unresolved product questions are explicitly listed only where a current decision is genuinely missing.
- [ ] #6 docs/stack.md remains authoritative for stack and architecture decisions, and any needed cross-links are added from the new docs.
- [ ] #7 The documentation explicitly states whether same-browser local two-player co-op is part of the first playable scope, and defines its controls and room relationship if included.
- [ ] #8 The documentation defines room capacity and player model, including maximum players for the first playable version, whether the host is always a player, and whether spectators are supported.
- [ ] #9 The documentation defines room readiness and start rules, including duplicate joins, late joins, room locking if applicable, host start authority, and host or guest disconnect outcomes.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
