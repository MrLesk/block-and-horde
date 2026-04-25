---
id: TASK-28.6
title: Polish weapon reticles and explosions
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:52'
updated_date: '2026-04-25 22:55'
labels:
  - rendering
  - weapons
  - effects
milestone: m-0
dependencies:
  - TASK-28.1
  - TASK-28.4
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - tests/game-rendering.test.ts
  - tests/game-weapons.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve the presentation of weapon aiming, projectile feedback, muzzle effects, and explosions so they feel intentional and readable in the larger arena. Keep reticles/effects renderer-owned and derived from host-authored weapon/simulation state, with no duplicate gameplay authority in Pixi.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pistol, shotgun, and grenade reticles are visually distinct, stable while moving, and readable over the arena art.
- [x] #2 Muzzle flashes, projectile trails or impacts, and explosions have richer layered presentation without changing damage, collision, or host authority.
- [x] #3 Explosion presentation includes a clear blast core/radius/debris moment and remains bounded for performance.
- [x] #4 Focused rendering tests cover reticle/effect entity generation, lifetimes, layering, and non-mutating snapshot behavior.
- [x] #5 Canonical visual/gameplay docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Improve weapon cue entities in render-frame: add richer pistol/shotgun/grenade aim markers while keeping them renderer-owned and derived from host weapon definitions.
2. Layer explosion presentation with bounded debris-burst effects in addition to core, blast ring, and impulse streaks.
3. Strengthen focused rendering tests for reticle IDs/assets and layered explosion effect generation/lifetimes without mutating snapshots.
4. Update gameplay and visual docs for the canonical reticle/explosion presentation.
5. Run targeted rendering/weapon tests plus lint, typecheck, full tests, whitespace checks, then finalize and commit TASK-28.6.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented renderer-owned weapon aim polish: pistol guide/endpoint markers, shotgun spread anchor plus pips, and grenade landing core plus blast cue, all derived from host-authored weapon definition snapshots.

Layered explosion events with bounded debris-burst fragments between the blast ring and impulse streaks without changing simulation damage, collision, authority, or projectile rules.

Updated focused render-frame tests for new reticle IDs/assets and explosion debris effects. Validation passed: bun test tests/game-rendering.test.ts tests/game-weapons.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Polished combat presentation for the current renderer pass. Weapon aim cues now distinguish pistol, shotgun, and grenade states with explicit guide, anchor, endpoint, landing, and blast markers derived from authoritative snapshot weapon definitions. Explosion events now render a bounded debris-fragment layer in addition to the existing core, blast ring, impulse streaks, and camera feedback, without changing gameplay authority or damage behavior.

Updated canonical gameplay and visual-language docs, and expanded render-frame tests to cover the new reticle/effect entities. Verification passed: `bun test tests/game-rendering.test.ts tests/game-weapons.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
