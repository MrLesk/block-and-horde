---
id: TASK-25
title: Improve arena gameplay feel and room presentation
status: Done
assignee:
  - Codex
created_date: '2026-04-25 18:33'
updated_date: '2026-04-25 18:45'
labels:
  - gameplay
  - rendering
  - ui
  - arena
milestone: m-0
dependencies:
  - TASK-24
documentation:
  - docs/stack.md
  - docs/setup.md
  - DEVELOPMENT.md
  - AGENTS.md
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Review the current in-game arena room and improve the gameplay feel and presentation without changing the public website shell. Focus on player-facing arena improvements: character facing/aiming, keyboard-driven facing, mouse cursor/aim feedback, clearer zombie movement and presence, and a stronger in-room visual restyle consistent with Block & Horde. Keep simulation state separate from Pixi/display state and do not introduce backwards-compatibility shims.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Arena player characters visually rotate toward their active aim/facing direction, including keyboard movement/facing when there is no stronger mouse aim signal.
- [x] #2 The game room exposes a clear custom aim cursor/crosshair that follows pointer movement over the arena and is hidden or inactive outside the game surface.
- [x] #3 Zombie entities are visually differentiated from players and their movement reads more accurately in the arena through direction, motion, spacing, or animation improvements backed by existing simulation state.
- [x] #4 The `/game` room presentation is restyled as the active play surface with improved HUD hierarchy, arena framing, and readable player/enemy states while preserving the existing website UI outside the room.
- [x] #5 Changes remain canonical for the new project: no compatibility fallbacks, no duplicated runtime paths, and Pixi/display state continues to read from simulation state rather than drive gameplay.
- [x] #6 Validation covers lint, typecheck, unit tests, browser/dev-server smoke of the game room, docs updates, and whitespace checks, or any limitation is captured in the final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Review the current `/game` runtime shell, HUD overlay, renderer frame mapping, runtime input layer, runtime SVG assets, and gameplay/visual docs.
2. Improve player facing by making aim resolve from active mouse aim, explicit aim keys, then movement direction, without changing simulation authority.
3. Add game-surface pointer tracking and a custom crosshair that follows the pointer only inside the arena.
4. Restyle the `/game` room and HUD as a full active play surface while leaving public website pages unchanged.
5. Improve enemy presentation by updating runtime SVG silhouettes and render-facing rotation to use movement or target direction from simulation state.
6. Update tests and docs for the new gameplay-room behavior.
7. Validate with targeted tests, full lint/typecheck/unit tests, browser smoke, and whitespace checks; then finalize TASK-25.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery: `/game` mounts `GameRuntimeShell.vue`, which owns runtime input, simulation stepping, and Pixi mounting. Rendering maps simulation snapshots to asset-backed entities in `render-frame.ts`; Pixi display state is synchronized in `pixi-renderer.ts`. Existing HUD state is data-driven through `GameHudOverlay.vue`. Runtime art is canonical SVG under `public/assets/game/v1`, with source sheet in `assets/source/game/v1/placeholder-sprites.svg`.

Implemented gameplay-room pass: pointer aim is active only inside the arena, keyboard movement now supplies facing when no stronger aim source is active, the game room uses a full active play surface with a custom crosshair, the HUD was restyled for in-game hierarchy, directional player/enemy SVG tokens were refreshed, and enemy render rotation now uses simulation movement/target state. Validation completed with `bun test tests/game-runtime.test.ts tests/game-rendering.test.ts tests/game-hud.test.ts tests/game-assets.test.ts`, `bun run validate`, `bun run validate:multi-client -- --url http://127.0.0.1:8787`, `git diff --check`, and an in-app browser smoke of `http://127.0.0.1:8787/game`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Improved the `/game` room gameplay feel and presentation. Player facing now resolves through active pointer aim, explicit aim keys, and movement fallback; the arena exposes a custom pointer crosshair only on the game surface; enemies and players use clearer directional SVG silhouettes; enemy render facing derives from simulation movement/target state; and the in-game HUD/arena frame were restyled without changing the public website shell. Docs and focused tests were updated, and lint, typecheck, unit tests, Cloudflare dry-run validation, multi-client smoke, browser smoke, and whitespace checks passed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
