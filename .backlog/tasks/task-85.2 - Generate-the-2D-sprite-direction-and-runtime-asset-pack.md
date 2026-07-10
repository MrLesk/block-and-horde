---
id: TASK-85.2
title: Generate the 2D sprite direction and runtime asset pack
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 22:27'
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
Create the current 2D visual direction for the PixiJS renderer using Codex image generation/imagegen for all new mockups, sprite source art, sprite sheets, and runtime visual assets. The output should be project-owned 2D art that reads clearly in the Block & Horde game camera: active players, common zombie variants, weapons, pickups, crates, barrels, walls, floor details, projectiles, impact effects, explosions, shadows, and HUD/world markers. Avoid Three.js model assets, GLB/GLTF runtime assets, manually drawn placeholder SVGs as the final source, or copied/protected third-party game art. Generated images must be reviewed as audience-facing game assets, then converted into deterministic runtime sheets/atlases and manifest entries for the PixiJS renderer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Codex image generation/imagegen is used to produce the accepted mockup direction and all new or replaced sprite/source-art imagery for this task.
- [x] #2 The accepted asset set covers players, at least the current zombie/enemy variants, weapons, pickups, crates, barrels, walls, projectiles, core combat effects, shadows, and required world/HUD markers used by the playable game route.
- [x] #3 Runtime assets are organized under the existing asset source/runtime directories with a deterministic generation or export path and clear project attribution/licensing notes.
- [x] #4 The game asset manifest and renderer-facing asset constants cover every committed runtime asset alias needed by the PixiJS renderer without stale Three.js/GLB model references.
- [x] #5 Accepted mockups and generated visual assets include compact overhead player-info treatments for online crowds and 1-16 local players, without large persistent player roster panels during active play.
- [x] #6 Accepted UI mockups cover the home surface with quick play plus host/join actions, a unified host/guest lobby that visibly supports 1-16 local players and 100+ online players, and mobile arena controls with next/previous weapon buttons instead of a wide weapon strip.
- [x] #7 Accepted lobby UI references distinguish local P1-P16 same-computer seats from remote online players, include local-player removal controls, and exclude ready/not-ready lobby state.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use built-in Codex image generation/imagegen only for new or replaced TASK-85.2 sprite/source-art imagery and any supplemental visual boards. If imagegen is unavailable in the worker context, stop and report instead of substituting hand-drawn placeholder SVGs or random designs.
2. Keep the existing reviewed mockups under docs/design/pixi-2d-pivot/mockups/ as visual references, not source-of-truth replacements. Do not create new canonical UI requirements from generated image text; written Backlog AC/DoD, docs/design/pixi-2d-pivot/README.md, and canonical docs remain authoritative.
3. Generate cohesive source boards for runtime sprite direction and overhead player-info treatment: original chunky top-down 2D arcade sprites, dark concrete arena language, strong readable silhouettes, no third-party game copying, no text/watermarks, flat chroma-key background for runtime sprite sources, and visual review at expected combat scale.
4. Cover P1-P16 player treatments, zombie/brute/runner enemies, weapons, pickups, crate, barrel, walls/floor details, projectiles, muzzle/impact/explosion effects, shadows, downed/interact/wave/local/remote/player-info markers, plus the UI mockup coverage required by the task using the existing reviewed mockups as the primary references.
5. Save accepted source images, prompts, and review notes under assets/source/game/v1/generated/task-85.2/ with clear provenance.
6. Add deterministic export tooling under assets/source/game/v1/ to produce transparent runtime PNGs and a contact sheet/preview evidence from the accepted generated source art.
7. Update public/assets/game/v1/manifest.json and app/game/assets/manifest.ts with renderer-facing aliases needed by the PixiJS renderer. Manifest cleanup may remove stale GLB/Three.js asset assumptions from the asset contract only; do not implement the PixiJS renderer or edit runtime renderer code owned by TASK-85.3.
8. Update focused docs/attribution: assets/source/game/ATTRIBUTION.md, docs/visual-language.md, and docs/design/pixi-2d-pivot/README.md only where needed to record generated-asset evidence and source/runtime asset workflow.
9. Update tests for manifest alias coverage, file existence, dimensions, transparent-background expectations, missing-alias failure cases, and runner/player alias coverage where relevant.
10. Validate with targeted asset/rendering tests, then bun run lint, bun run typecheck, bun run test, git diff --check, and contact-sheet or browser preview evidence; record visual review evidence and validation results in Backlog before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. The task acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md are the source of truth; generated image text, room codes, labels, and icons must be ignored when they conflict with the written requirements.

Supervisor approved Aquinas's TASK-85.2 plan with two constraints: keep existing reviewed mockups as visual references rather than replacing canonical UI requirements with generated image text, and keep manifest cleanup inside the asset contract without implementing renderer code owned by TASK-85.3. Implementation is now authorized for TASK-85.2.

Supervisor approved the implementation plan with two constraints: existing reviewed mockups remain visual references only, and manifest cleanup must stay within the asset contract without implementing TASK-85.3 renderer replacement. Beginning implementation under that scope.

Aquinas produced a supervisor-approved TASK-85.2 plan, but after implementation authorization missed direct status polling while running. Supervisor stopped the worker while preserving the worktree. Current TASK-85.2 implementation files appear not to have been edited beyond Backlog plan/notes, but the replacement must inspect the current diff before proceeding.

Replacement worker Hume inspected TASK-85.2, current diff, asset pipeline, manifests, tests, visual docs, Backlog workflows, context-hunter, and imagegen. Hume confirmed built-in imagegen is available in its context and the approved plan still fits with no amendment. Supervisor approves implementation under the already recorded plan and constraints.

Replacement implementation worker began TASK-85.2 after supervisor approval. Scope remains the recorded plan: built-in imagegen source art, deterministic export/contact-sheet path, manifest/assets/tests/docs/attribution only. Will not edit TASK-86 runtime/input files, TASK-85.3 renderer implementation, or TASK-87 UI implementation.

Implementation complete for TASK-85.2. Built-in Codex imagegen created `assets/source/game/v1/generated/task-85.2/source-sprite-board.png` and `assets/source/game/v1/generated/task-85.2/overhead-player-info-review.png`; originals remain in `/Users/alex/.codex/generated_images/019e1e38-c504-7e63-b8db-6a04cffc0489/`. Added deterministic export script `assets/source/game/v1/export-task-85-2-assets.mjs`, runtime PNG assets under `public/assets/game/v1/`, contact sheet `task-85.2-runtime-contact-sheet.png`, combat-scale preview `task-85.2-combat-scale-preview.png`, prompts, and review notes. Visual review: accepted board covers P1-P16 players, zombie/brute/runner enemies, weapons, pickups, crate/barrel/walls/floor details, projectiles, effects, ground shadow, and overhead markers. Generated text-like marker cells were not used as runtime text requirements; preview label text is deterministic script output. Validation passed: bunx vitest run tests/game-assets.test.ts, bunx vitest run tests/game-rendering.test.ts, bun run lint, bun run typecheck, bun run test, and git diff --check. Unrelated dirty TASK-86/runtime files were left untouched.

Closeout correction: `assets/source/game/v1/export-task-85-2-assets.mjs` imports `sharp`, so `sharp` is now declared explicitly as a devDependency (`0.34.5`) instead of relying on the transitive copy from the current toolchain. `bun.lock` was refreshed with the root devDependency entry. Validation for the correction passed: `bun assets/source/game/v1/export-task-85-2-assets.mjs`, `bunx vitest run tests/game-assets.test.ts`, and scoped `git diff --check` for TASK-85.2-owned files plus package metadata.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented the TASK-85.2 generated 2D runtime asset pack. Built-in Codex imagegen produced the accepted source sprite board and overhead player-info review board, with prompts and review notes saved under `assets/source/game/v1/generated/task-85.2/`. Added `assets/source/game/v1/export-task-85-2-assets.mjs` to deterministically crop the accepted source board, remove the chroma-key background, export transparent 64px runtime PNGs, and generate the contact sheet plus combat-scale preview evidence.

Updated the runtime asset contract with P1-P16 player aliases, zombie/brute/runner enemies, weapon icons, pickups, props, arena details, projectiles, effects, shadows, and overhead/player-info markers. Replaced the manifest’s runtime visual asset entries with PNG texture aliases and no GLB/GLTF references. Updated focused attribution and visual docs to record the generated source path, deterministic export path, and review evidence without changing UI implementation scope.

Strengthened asset tests for manifest coverage, file existence, PNG dimensions, alpha-corner transparency checks, missing-alias failure behavior, runner/player alias coverage, and source/evidence presence. Validation passed: `bunx vitest run tests/game-assets.test.ts`, `bunx vitest run tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. Visual evidence reviewed: `task-85.2-runtime-contact-sheet.png` and `task-85.2-combat-scale-preview.png` show combat-scale readability, compact overhead labels, and minimal active-play global HUD chrome. Unrelated dirty TASK-86/runtime files were left untouched.

Closeout correction: declared `sharp` `0.34.5` explicitly in `devDependencies` for the deterministic source asset export tooling and refreshed `bun.lock`, so `export-task-85-2-assets.mjs` no longer relies on an undeclared transitive dependency. Reran `bun assets/source/game/v1/export-task-85-2-assets.mjs`, `bunx vitest run tests/game-assets.test.ts`, and scoped `git diff --check`; all passed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
- [x] #6 Automated asset tests cover manifest coverage, file existence, dimensions, transparent-background expectations where applicable, and missing-alias failure cases.
- [x] #7 A generated contact sheet or browser asset-preview page is reviewed at expected combat scale with screenshot or equivalent evidence recorded.
- [x] #8 Whitespace/diff check passes or limitation documented.
- [x] #9 Visual review evidence verifies overhead labels remain readable at combat scale and that active-play mockups keep global UI minimal.
<!-- DOD:END -->
