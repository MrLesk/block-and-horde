---
id: TASK-28.2
title: Enlarge the canonical arena
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:51'
updated_date: '2026-04-25 21:55'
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
- [x] #1 The local playable arena bounds and entrance positions are enlarged compared with the current canonical arena.
- [x] #2 Spawn, crate, barrel, entrance, and player placements remain readable and reachable within the larger arena.
- [x] #3 Rendering/camera behavior still frames the larger arena correctly on desktop and mobile viewports.
- [x] #4 Focused tests cover the new arena dimensions/object placement and relevant render bounds behavior.
- [x] #5 Canonical gameplay/visual docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update createLocalPlayableSimulationConfig so the canonical arena is wider and taller, with wall and entrance positions moved outward and arena objects spread across the larger play space.
2. Keep the same local/online simulation code path and avoid renderer-specific gameplay data.
3. Add focused local-playable tests for the enlarged wall sizes, entrance positions, and increased object layout.
4. Add focused rendering coverage that render bounds/camera can include the larger arena.
5. Update canonical gameplay/visual docs with the larger arena shape, then run targeted tests, full tests, lint, typecheck, and whitespace check before committing TASK-28.2.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Expanded the canonical local arena from the smaller 18x12 wall layout to a wider 26x16 wall layout, giving about 25x15 world units of playable interior space. Entrances moved outward, spawn area grew slightly, and crates/barrels were spread into four readable pairs across the larger room.

Verification passed: bun test tests/game-local-playable.test.ts tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enlarged the canonical local playable arena while preserving the same host-owned simulation and render pipeline. The wall layout is now 26 by 16 world units with about 25 by 15 units of playable interior space, entrances are pushed outward, the central spawn area is slightly larger, and crates/barrels are distributed across the larger arena to keep pressure lanes and explosive opportunities readable.

Added focused local-playable assertions for wall dimensions, entrance positions, spawn size, and object counts. Added render coverage confirming the enlarged arena floor bounds and desktop/mobile camera framing. Updated gameplay and visual docs to describe the larger arena and allowed camera zoom behavior.

Validation passed: bun test tests/game-local-playable.test.ts tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
