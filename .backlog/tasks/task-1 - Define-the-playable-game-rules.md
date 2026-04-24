---
id: TASK-1
title: Define the playable game rules
status: Done
assignee:
  - Worker TASK-1
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:47'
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
- [x] #1 Canonical gameplay documentation exists under docs/ and describes the first playable room experience end to end.
- [x] #2 The documentation defines host and guest player responsibilities using player-facing language where relevant.
- [x] #3 The documentation defines the room lifecycle from create/invite/join through match start, in-game play, pause/disconnect, and match end.
- [x] #4 The documentation defines the core combat loop, including movement, aiming, weapons, enemies, waves, damage, pickups, breakables, and win/loss or survival rules.
- [x] #5 Unresolved product questions are explicitly listed only where a current decision is genuinely missing.
- [x] #6 docs/stack.md remains authoritative for stack and architecture decisions, and any needed cross-links are added from the new docs.
- [x] #7 The documentation explicitly states whether same-browser local two-player co-op is part of the first playable scope, and defines its controls and room relationship if included.
- [x] #8 The documentation defines room capacity and player model, including maximum players for the first playable version, whether the host is always a player, and whether spectators are supported.
- [x] #9 The documentation defines room readiness and start rules, including duplicate joins, late joins, room locking if applicable, host start authority, and host or guest disconnect outcomes.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read the repo canonical docs and task metadata, then keep edits scoped to docs/gameplay.md and TASK-1 Backlog updates.
2. Create docs/gameplay.md as the current product truth for the first playable game: room/player model, lifecycle, readiness/start rules, host authority, disconnect outcomes, arena rules, combat loop, enemies, waves, damage, pickups, breakables, scoring/progression, and match end.
3. Cross-link docs/stack.md from gameplay.md instead of changing stack decisions.
4. Run available validation commands from the existing project scripts; if the app/test setup is incomplete, record the limitation in TASK-1 notes/final summary and leave DoD items checked only when satisfied or explicitly documented as limitations.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Context brief: L1 documentation task. Closest authoritative source is docs/stack.md; adjacent implementation tasks TASK-6, TASK-8, TASK-9, TASK-18, TASK-19, TASK-20, and TASK-21 will consume this gameplay contract. Main risk is making speculative architecture or future-scope claims, so docs/gameplay.md will use current-state product rules, link to docs/stack.md for stack authority, and keep room/combat decisions direct with no app/config edits.

Validation: `git diff --check` passed. No package.json, lockfile, Nuxt config, TypeScript config, or test config exists in the repository yet, so there are no project lint, typecheck, or unit-test commands to run for this docs-only task.

Supervisor clarification received after finalization: keep gameplay docs canonical-current only with no fallback or compatibility framing. Reviewing docs/gameplay.md for fallback/compatibility language before re-finalizing.

Clarification follow-up: scanned docs/gameplay.md for fallback/compatibility/history/planning language and removed the only fallback-framed sentence. The gameplay doc now states rejected joins directly as current product behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added docs/gameplay.md as the canonical first-playable gameplay contract for Block & Horde.
- Defined the two-player room model, host-as-player authority, guest responsibilities, same-browser local co-op controls, spectator exclusion, duplicate and late join handling, readiness/start rules, pause/disconnect outcomes, and match restart behavior.
- Defined the survival combat loop: movement, aiming, weapons, enemies, waves, damage, pickups, breakables, barrels, scoring, and run results.
- Applied the supervisor clarification by keeping gameplay language canonical-current and removing fallback-framed wording.

Validation:
- Ran `git diff --check` successfully.
- Scanned docs/gameplay.md for fallback/compatibility/history/planning terms; no matches remain.
- No package.json, lockfile, Nuxt config, TypeScript config, or test config exists yet, so project lint, typecheck, and unit-test commands are not available to run.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
