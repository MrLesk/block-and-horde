---
id: TASK-107.2.2
title: Add cooperative survival and improvised defenses
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 01:05'
labels: []
dependencies: []
parent_task_id: TASK-107.2
ordinal: 137000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Extend the simulation with multiple fighters, player health, downing, three-second revives, Barricade and Volatile Drum placement, endpoint snapping, exact rejection reasons, build budget, structure damage/destruction, crates, pickups, explosions, chain reactions, and environmental player damage.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 One through sixteen same-computer fighters and online authority rosters beyond sixteen share deterministic health, down, revive, failure, and restart behavior without a simulation admission cap
- [x] #2 Barricade and Volatile Drum placement and destruction implement every canonical validation, budget, snapping, collision, refund, and chain-reaction rule
- [x] #3 Tests prove pickups, breakables, explosions, friendly-fire boundaries, and no-route-permission placement
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace the single selected cooldown with canonical per-item inventory state and direct expanded JSON/binary snapshots.
2. Add fixed-point oriented geometry, Barricade and Volatile Drum placement, snapping, exact rejection order, collision, and active build budgets.
3. Add deterministic revive, solid movement/projectile/enemy interactions, structures, crates, pickups, explosions, chains, and bounded knockback in focused modules.
4. Add exact-tick inventory, roster, revive, placement, geometry, destruction, pickup, explosion, replay, and contract tests; update canonical docs.
5. Run Rust check/tests/fmt, release WASM, and full repository validation; self-review and commit locally, holding the push for independent reviews.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented direct per-item inventory, deterministic expanding authority spawn rings, fixed-point oriented placement/collision, revive state, structures, pickups, explosion chains, and bounded knockback in focused simulation modules. Validation passed: 51 Rust tests, 4 app tests, cargo check/fmt, release wasm32 build, lint, typecheck, Cloudflare build/config/dry-run, local Worker smoke, and git diff checks.

Independent spec review found five required corrections: swept projectile collision and nearest-hit ordering, immediate all-down finalization after removing the last living reviver, explicit build-count kinds, a stronger downed collision regression, and complete JSON StepOutput roundtrip coverage.

Resolved the independent review with deterministic swept projectile collision from segment start through segment end, nearest time-of-impact and stable-ID tie ordering; immediate allPlayersDown finalization when the final alive reviver is removed; explicit Barricade/Volatile Drum budget counting; stronger downed collision coverage; and complete strict JSON StepOutput roundtrips across every event variant. Validation passed with 56 Rust tests and 4 app tests, cargo check/fmt, release wasm32 build, lint, typecheck, Cloudflare build/config/dry-run, local Worker smoke, and git diff checks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added the cooperative survival and improvised-defense authority contract: uncapped deterministic fighter rosters, exact revives and disconnect outcomes, Sidearm/Barricade/Volatile Drum inventory, oriented placement and snapping, swept nearest-hit projectile collision, explicit defense budgets, solid/destructible collision, crates and eligible pickups, environmental explosions, and stable chain reactions. Expanded strict JSON/binary snapshots and every event contract, updated canonical gameplay/simulation/protocol docs, and verified the full repository validation suite.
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
