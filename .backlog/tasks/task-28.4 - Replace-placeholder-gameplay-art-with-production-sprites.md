---
id: TASK-28.4
title: Replace placeholder gameplay art with production sprites
status: To Do
assignee: []
created_date: '2026-04-25 21:52'
labels:
  - assets
  - rendering
  - visual-design
milestone: m-0
dependencies:
  - TASK-28.1
  - TASK-28.3
documentation:
  - AGENTS.md
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - public/assets/game/v1/manifest.json
  - app/game/assets/manifest.ts
  - app/game/rendering/render-frame.ts
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-28
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the placeholder-feeling gameplay art with a cohesive production sprite pass suitable for the top-down Block & Horde room. Use generated raster assets where they materially improve characters/enemies/effects, preserve the existing asset manifest pipeline, update source attribution, and keep rendering driven by simulation state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Players, enemy types, core breakables, pickups, projectiles, and effect assets read as cohesive production game sprites rather than placeholders.
- [ ] #2 Generated assets are saved in the workspace, referenced from the canonical manifest, and have source prompts/attribution recorded under assets/source/game.
- [ ] #3 Asset dimensions, anchors, and visual language remain compatible with the Pixi renderer and gameplay collision sizes.
- [ ] #4 Focused asset/rendering tests cover manifest entries, file existence, and representative alias mapping.
- [ ] #5 Canonical visual docs are updated; lint, typecheck, targeted tests, full tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
