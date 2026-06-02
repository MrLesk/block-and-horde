---
id: TASK-105.4
title: Generate and integrate polished arena assets
status: To Do
assignee: []
created_date: '2026-06-02 18:10'
labels:
  - assets
  - imagegen
  - arena
dependencies: []
documentation:
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
modified_files:
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - assets/source/game/v1/generated
  - public/assets/game/v1
  - app/game/assets/manifest.ts
  - public/assets/game/v1/manifest.json
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-105
priority: medium
ordinal: 121000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use the image generation workflow to produce polished raster arena assets for terrain tiles, doors/entrances, walls, barrels, crates, and related arena props. Final assets must be saved into the project asset tree, referenced by the manifest, and aligned with the current top-down sprite visual language.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Generated terrain, entrance/door, wall, barrel, crate, and arena prop assets are committed under the project asset tree and not left under the Codex generated-images directory.
- [ ] #2 The asset manifest and TypeScript asset aliases reference the final runtime assets without obsolete debris entries.
- [ ] #3 Generated asset prompts and source/attribution context are recorded in the existing source asset documentation area.
- [ ] #4 Asset tests verify referenced files exist and meet the expected PNG/runtime asset constraints.
- [ ] #5 The game scene renders the new assets without broken aliases or missing textures.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
