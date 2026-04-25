---
id: TASK-28.2
title: Enlarge the canonical arena
status: To Do
assignee: []
created_date: '2026-04-25 21:51'
labels:
  - gameplay
  - simulation
  - rendering
milestone: m-0
dependencies:
  - TASK-28.1
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - app/game/runtime/local-playable-match.ts
  - app/game/rendering/render-frame.ts
  - tests/game-local-playable.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the first playable `/game` arena meaningfully larger while preserving the same host-owned simulation and local/online room code path. Update the canonical local playable arena layout, object placement, camera/readability expectations, docs, and tests so players have more room to kite, revive, and use explosives.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The local playable arena bounds and entrance positions are enlarged compared with the current canonical arena.
- [ ] #2 Spawn, crate, barrel, entrance, and player placements remain readable and reachable within the larger arena.
- [ ] #3 Rendering/camera behavior still frames the larger arena correctly on desktop and mobile viewports.
- [ ] #4 Focused tests cover the new arena dimensions/object placement and relevant render bounds behavior.
- [ ] #5 Canonical gameplay/visual docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
