---
id: TASK-28.3
title: Retune horde pacing with slower base zombies and fast late threats
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:52'
updated_date: '2026-04-25 22:46'
labels:
  - gameplay
  - simulation
  - enemies
  - rendering
milestone: m-0
dependencies:
  - TASK-28.2
  - TASK-28.7
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/simulation.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/game/simulation/simulation-core.ts
  - app/game/simulation/types.ts
  - app/game/rendering/render-frame.ts
  - app/game/multiplayer/protocol.ts
  - tests/game-enemies.test.ts
  - tests/game-waves.test.ts
  - tests/game-rendering.test.ts
  - tests/game-multiplayer-protocol.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Retune enemy movement so early basic zombies are slower and more readable, while later waves introduce faster enemy pressure through a distinct canonical enemy behavior rather than hidden speed scaling. Keep enemy AI and physics host-owned, update render/protocol/docs/tests for any new enemy kind or wave selection rules, and avoid compatibility fallbacks for old snapshot shapes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Basic zombies move slower in early waves and remain readable under the current fixed-tick simulation.
- [x] #2 Later waves introduce faster enemy pressure through a documented distinct enemy kind or explicit canonical wave rule.
- [x] #3 Enemy spawn selection, targeting, contact damage, knockback, score, and render identity remain deterministic and covered by focused tests.
- [x] #4 Multiplayer protocol validation accepts only the new canonical snapshot/event shapes required by the enemy model.
- [x] #5 Canonical gameplay/simulation/visual/protocol docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Treat TASK-28.7 as the completed base-speed/readability slice for slower early zombies.
2. Add a distinct canonical late-wave runner enemy kind in simulation state with its own movement speed, health, contact profile, score value, and deterministic wave selection.
3. Update rendering to give runners a distinct readable identity from existing generated enemy art without adding a fallback path.
4. Update multiplayer/protocol docs and validation fixtures so host snapshots can carry the new canonical enemy kind through the existing snapshot entity channel.
5. Update gameplay, simulation, visual docs and focused enemy/wave/render/protocol tests.
6. Run targeted tests, lint, typecheck, full tests, whitespace checks, then finalize and commit TASK-28.3.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added canonical runner enemy kind as late-wave fast pressure. Runners have 45 health, move at 2.35 units/second, deal 8 contact damage inside 0.74 units every 30 ticks, apply lighter contact knockback, and award 35 score. Wave selection now gives brute spawns priority and introduces runners from wave 4 on every fourth spawn when that spawn is not already a brute. Rendering gives runners a distinct smaller warm-tinted identity from the generated zombie art. Protocol fixtures/docs now include runner in host snapshot enemy entities. Validation passed: bun test tests/game-enemies.test.ts tests/game-waves.test.ts tests/game-rendering.test.ts tests/game-multiplayer-protocol.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the horde pacing retune by adding a canonical late-wave runner enemy kind on top of the slower base enemy tuning from TASK-28.7. Runners are lower-health, faster enemies with lighter contact damage and deterministic wave selection starting at wave 4, every fourth spawn unless the spawn is already reserved for a brute.

Rendering now gives runners a distinct warm-tinted, smaller identity while keeping gameplay state host-owned. Gameplay, simulation, visual, and protocol docs were updated, and protocol fixtures carry runner snapshot data through the existing host snapshot entity channel.

Validation passed: bun test tests/game-enemies.test.ts tests/game-waves.test.ts tests/game-rendering.test.ts tests/game-multiplayer-protocol.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
