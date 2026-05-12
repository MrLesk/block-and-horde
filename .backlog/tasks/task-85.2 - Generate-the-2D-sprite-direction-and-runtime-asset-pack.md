---
id: TASK-85.2
title: Generate the 2D sprite direction and runtime asset pack
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 20:52'
labels:
  - visual-design
  - assets
  - rendering
  - tests
milestone: m-1
dependencies:
  - TASK-85.1
references:
  - docs/design/pixi-2d-pivot/imagegen/imagegen-ui-direction-board.png
  - docs/design/pixi-2d-pivot/mockups/mockup-home.png
  - docs/design/pixi-2d-pivot/mockups/mockup-unified-lobby.png
  - docs/design/pixi-2d-pivot/mockups/mockup-arena-hud.png
  - docs/design/pixi-2d-pivot/mockups/mockup-mobile-arena.png
documentation:
  - docs/visual-language.md
  - docs/stack.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - assets/source/game
  - public/assets/game
  - app/game/assets/manifest.ts
  - docs/visual-language.md
  - assets/source/game/ATTRIBUTION.md
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-85
priority: high
ordinal: 1200
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the current 2D visual direction for the PixiJS renderer using Codex image generation/imagegen for all new mockups, sprite source art, sprite sheets, and runtime visual assets. The output should be project-owned 2D art that reads clearly in the Block & Horde game camera: active players, common zombie variants, weapons, pickups, crates, barrels, walls, floor details, projectiles, impact effects, explosions, shadows, and HUD/world markers. Avoid Three.js model assets, GLB/GLTF runtime assets, manually drawn placeholder SVGs as the final source, or copied/protected Boxhead art. Generated images must be reviewed as audience-facing game assets, then converted into deterministic runtime sheets/atlases and manifest entries for the PixiJS renderer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Codex image generation/imagegen is used to produce the accepted mockup direction and all new or replaced sprite/source-art imagery for this task.
- [ ] #2 The accepted asset set covers players, at least the current zombie/enemy variants, weapons, pickups, crates, barrels, walls, projectiles, core combat effects, shadows, and required world/HUD markers used by the playable game route.
- [ ] #3 Runtime assets are organized under the existing asset source/runtime directories with a deterministic generation or export path and clear project attribution/licensing notes.
- [ ] #4 The game asset manifest and renderer-facing asset constants cover every committed runtime asset alias needed by the PixiJS renderer without stale Three.js/GLB model references.
- [ ] #5 Accepted mockups and generated visual assets include compact overhead player-info treatments for online crowds and 1-16 local players, without large persistent player roster panels during active play.
- [ ] #6 Accepted UI mockups cover the home surface with quick play plus host/join actions, a unified host/guest lobby that visibly supports 1-16 local players and 100+ online players, and mobile arena controls with next/previous weapon buttons instead of a wide weapon strip.
- [ ] #7 Accepted lobby UI references distinguish local P1-P16 same-computer seats from remote online players, include local-player removal controls, and exclude ready/not-ready lobby state.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read the canonical visual-language and stack docs after TASK-85.1.
2. Use Codex image generation/imagegen to create candidate 2D mockups and sprite/source-art sheets for players, enemy variants, props, pickups, projectiles, effects, shadows, and markers.
3. Select the readable direction in the game camera assumptions, then convert accepted images into deterministic runtime sprite sheets/atlas assets and manifest aliases.
4. Update attribution/licensing notes and visual-language docs for the imagegen-based asset workflow.
5. Add or update asset/manifest/rendering tests.
6. Verify the visual output through a contact sheet or browser asset-preview page, then complete the project and task-specific DoD.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. The task acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md are the source of truth; generated image text, room codes, labels, and icons must be ignored when they conflict with the written requirements.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
- [ ] #6 Automated asset tests cover manifest coverage, file existence, dimensions, transparent-background expectations where applicable, and missing-alias failure cases.
- [ ] #7 A generated contact sheet or browser asset-preview page is reviewed at expected combat scale with screenshot or equivalent evidence recorded.
- [ ] #8 Whitespace/diff check passes or limitation documented.
- [ ] #9 Visual review evidence verifies overhead labels remain readable at combat scale and that active-play mockups keep global UI minimal.
<!-- DOD:END -->
