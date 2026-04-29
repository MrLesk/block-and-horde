---
id: TASK-42
title: Replace aim crosshairs with overhead weapon indicators
status: Done
assignee:
  - Codex
created_date: '2026-04-29 21:09'
updated_date: '2026-04-29 21:19'
labels:
  - gameplay
  - rendering
dependencies: []
modified_files:
  - app/game/assets/manifest.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - assets/source/game/v1/generate-oblique-sprites.mjs
  - assets/source/game/v1/generated/task-28.4-prompts.md
  - assets/source/game/v1/oblique/ui/aim-reticle.svg
  - docs/visual-language.md
  - public/assets/game/v1/manifest.json
  - public/assets/game/v1/ui/aim-reticle.png
  - public/assets/game/v1/ui/aim-reticle.svg
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove in-world crosshair and aim cue clutter from the game scene and show each active player's current weapon beside the overhead health bar instead.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local player aim crosshair and weapon aim cue entities are no longer emitted into the render frame.
- [x] #2 Each active player has a compact in-world current-weapon indicator positioned beside the overhead health bar.
- [x] #3 The weapon indicator is driven by authoritative player current-weapon state.
- [x] #4 Renderer tests cover removal of crosshair cues and weapon indicator mapping.
- [x] #5 Canonical visual-language docs describe the overhead health and weapon indicator presentation.
- [x] #6 Targeted tests and project validation pass.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by the user's direct request:
1. Stop emitting local-player aim/crosshair cue entities from `app/game/rendering/render-frame.ts` while preserving player aim direction for actor/weapon rotation.
2. Emit `ui:weapon:<player>` entities beside each live player's overhead health bar, driven by `player.currentWeapon`.
3. Add Three.js UI marker presentation for those weapon indicators with compact pistol, shotgun, and grenade shapes.
4. Update renderer tests for crosshair removal and weapon indicator mapping.
5. Update `docs/visual-language.md` to make overhead health plus current weapon indicator canonical.
6. Run targeted tests, full validation, and commit with the backlog task.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Removed local aim cue emission and the committed aim-reticle runtime/source assets. Added `ui:weapon:<player>` render entities beside live players' overhead health bars, mapped from authoritative `currentWeapon`. Three.js now renders compact pistol, shotgun, and grenade overhead indicators. Browser QA confirmed no crosshair visible and no app runtime errors; the screenshot is `tmp/task-42-square-no-crosshairs-weapon.png`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Removed in-world crosshair and aim cue entities from render-frame output.
- Added overhead current-weapon indicators beside each live player's health bar, driven by `player.currentWeapon`.
- Added Three.js models for compact pistol, shotgun, and grenade indicators.
- Removed the aim-reticle runtime/source assets from the manifest and asset generator.
- Updated visual-language docs and rendering/asset tests.

Validation:
- `bun test tests/game-rendering.test.ts tests/game-assets.test.ts tests/game-local-playable.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `git diff --check`
- Browser QA at `http://127.0.0.1:8787/game`, screenshot saved to `tmp/task-42-square-no-crosshairs-weapon.png`; no app runtime errors observed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
