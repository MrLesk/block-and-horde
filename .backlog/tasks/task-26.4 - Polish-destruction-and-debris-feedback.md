---
id: TASK-26.4
title: Polish destruction and debris feedback
status: Done
assignee:
  - '@Codex'
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 20:19'
labels:
  - gameplay
  - physics
  - rendering
  - destruction
milestone: m-0
dependencies:
  - TASK-25
  - TASK-26.2
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/simulation.md
  - docs/visual-language.md
  - app/game/simulation/simulation-core.ts
  - app/game/rendering/render-frame.ts
  - tests/game-simulation.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make crates, barrels, and breakable objects feel physical and satisfying when destroyed while preserving strict performance budgets. Gameplay-relevant debris must remain bounded and authoritative in the host simulation; cosmetic destruction feedback may be renderer-only when it does not affect gameplay.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Crates and barrels produce readable destruction feedback, including directional debris or particles, without unbounded gameplay-relevant entity growth.
- [x] #2 Gameplay-relevant debris remains capped, deterministic, and simulation-owned; cosmetic debris is bounded, pooled or short-lived, and never drives gameplay.
- [x] #3 Barrel explosions and chained breakable destruction communicate blast radius, impulse, and affected objects clearly in the renderer.
- [x] #4 Focused tests cover debris budget behavior, destruction events/effects, and non-mutating render mappings.
- [x] #5 Canonical gameplay/simulation/visual docs describe destruction and debris behavior; lint, typecheck, unit tests, browser smoke, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve the current simulation/render split: authoritative crate/barrel destruction, debris, knockback, and explosion chains stay in `app/game/simulation/simulation-core.ts`; renderer work consumes snapshots/events only.
2. Improve deterministic debris by deriving bounded debris count, direction, size, velocity, damage, and health from the destroyed object id/index and remaining performance budgets, without runtime fallback or unbounded entity growth.
3. Enrich destruction events with source position and spawned/affected ids so renderer feedback can show crate/barrel destruction, debris bursts, explosion radius, impulse direction, and chain-affected objects from existing event/snapshot data.
4. Add renderer-only short-lived effect kinds/mappings for debris shards, blast rings, and impulse/affected highlights using the existing render-effect collection and Pixi sprite path; keep mappings non-mutating.
5. Add focused tests in existing simulation/render test files for debris caps, deterministic debris/destruction events, barrel chain events/effects, and non-mutating render mappings; update canonical gameplay/simulation/visual docs and run the required validation commands.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Coordinator started TASK-26.4 after local verification of TASK-26.3 follow-up. This worker should own destruction/debris behavior and avoid overlapping weapon/revive semantics.

Worker E discovery: current sibling changes already added enemy spawn presentation, combat feedback, snapshot-derived damage/impact effects, and audio cues. TASK-26.4 will extend existing simulation destruction and render-effect contracts without changing gameplay authority boundaries or touching unrelated HUD/audio/spawn work.

Implementation complete. Focused simulation/render tests passed, full lint/typecheck/unit tests passed, `git diff --check` passed, and `bun scripts/multi-client-smoke.mjs --url http://127.0.0.1:8787` passed against the already-running local Worker. `bun run dev` could not start a second Worker because 127.0.0.1:8787 was already in use; the existing Worker returned 200 for `/game` and was used for smoke validation. Codex in-app browser setup was unavailable because no IAB backend was discovered.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented polished destruction and debris feedback while preserving host-owned gameplay authority. Crate destruction now emits up to three deterministic gameplay debris bodies directed by the hit or explosion source and bounded by debris/dynamic-body budgets; breakable destruction events include source positions and spawned ids. Barrel chains continue through authoritative explosion events with affected ids, and renderer mappings now add short-lived blast rings, impulse streaks, and bounded visual debris bursts from events/snapshots only. Gameplay debris renders as rotated/tinted simulation-owned arena objects, and active renderer effects are capped.

Updated canonical gameplay, simulation, and visual-language docs for crate debris, barrel visual fragments, explosion radius/impulse feedback, and renderer-only cosmetic debris. Added focused simulation/render coverage for debris caps, destruction events, barrel explosion chains, blast/impulse/debris effects, and non-mutating render mappings.

Validation: focused `bun test tests/game-physics.test.ts tests/game-performance.test.ts tests/game-rendering.test.ts` passed; `bun run lint` passed; `bun run typecheck` passed; `bun run test` passed with 18 files and 100 tests; `git diff --check` passed; `bun scripts/multi-client-smoke.mjs --url http://127.0.0.1:8787` passed. A fresh `bun run dev` could not bind 127.0.0.1:8787 because another local Worker was already running, so browser smoke used that existing reachable Worker. Codex in-app browser was unavailable because no IAB backend was discovered.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
