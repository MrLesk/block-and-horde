---
id: TASK-28.3
title: Retune horde pacing with slower base zombies and fast late threats
status: To Do
assignee: []
created_date: '2026-04-25 21:52'
labels:
  - gameplay
  - simulation
  - enemies
  - rendering
milestone: m-0
dependencies:
  - TASK-28.2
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
- [ ] #1 Basic zombies move slower in early waves and remain readable under the current fixed-tick simulation.
- [ ] #2 Later waves introduce faster enemy pressure through a documented distinct enemy kind or explicit canonical wave rule.
- [ ] #3 Enemy spawn selection, targeting, contact damage, knockback, score, and render identity remain deterministic and covered by focused tests.
- [ ] #4 Multiplayer protocol validation accepts only the new canonical snapshot/event shapes required by the enemy model.
- [ ] #5 Canonical gameplay/simulation/visual/protocol docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
