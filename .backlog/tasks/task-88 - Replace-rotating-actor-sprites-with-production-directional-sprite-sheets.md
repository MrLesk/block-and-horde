---
id: TASK-88
title: Replace rotating actor sprites with production directional sprite sheets
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-13 06:27'
updated_date: '2026-05-13 07:18'
labels:
  - visual-design
  - assets
  - rendering
  - tests
milestone: m-1
dependencies:
  - TASK-85.2
  - TASK-85.3
  - TASK-85.4
documentation:
  - docs/visual-language.md
  - docs/stack.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - AGENT-SPAWN-NOTES.md
  - assets/source/game/ATTRIBUTION.md
  - assets/source/game/v1/export-task-88-directional-actors.mjs
  - assets/source/game/v1/generated/task-88
  - public/assets/game/v1/characters
  - public/assets/game/v1/manifest.json
  - app/game/assets/manifest.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - docs/visual-language.md
  - docs/design/pixi-2d-pivot/README.md
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
priority: high
ordinal: 56000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Player and enemy actors must read as polished top-down 2D sprites instead of single sprites rotated by the renderer. This work replaces the draft rotating presentation with production-ready directional actor art for local players, online players, zombies, brutes, and runners while preserving the minimal active-play HUD and overhead player information model already documented for Block & Horde.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player actors use clear production-ready directional sprites for all sixteen local player identities plus host and guest identities; actor bodies and weapon-side silhouettes remain readable at combat scale.
- [x] #2 Zombie, brute, and runner actors use clear production-ready directional sprites with distinct silhouettes, and their facing is derived from target, movement, or fallback facing state instead of visually rotating a single flat sprite.
- [x] #3 The renderer no longer rotates player or enemy actor sprites to express facing; projectiles, effects, debris, markers, and other rotation-owned presentation still rotate where appropriate.
- [x] #4 Directional actor assets are generated or replaced through Codex image generation/imagegen, visually reviewed, cleaned into deterministic transparent runtime assets, registered in the manifest, and attributed in the project asset records.
- [x] #5 Dense-room rendering keeps directional actor readability for hundreds of enemies and many players, including the particle or low-detail path used when zombie counts exceed the display-object budget.
- [x] #6 Focused asset and rendering tests verify directional manifest coverage, runtime file existence, actor-facing selection, no player/enemy sprite-rotation regressions, and dense-enemy directional rendering behavior.
- [x] #7 Visual evidence shows the accepted directional actors at target combat scale with mixed P1-P16 local players, remote/online players, zombies, brutes, and runners; the evidence is clearly marked as review support, not as a source of truth for product rules.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved implementation plan for TASK-88:

1. Generate and review production actor direction sheets with Codex built-in image generation/imagegen. Use eight facing directions for actors: east, southeast, south, southwest, west, northwest, north, and northeast. Cover P1-P16 local player identities, explicit host and guest aliases, and zombie/brute/runner enemies. Host and guest should remain explicit renderer-facing aliases; they may intentionally share P1/P2 directional source art if that keeps the identity model clear and avoids unnecessary extra characters.
2. Store TASK-88 source/evidence under `assets/source/game/v1/generated/task-88/`: prompts, accepted/rejected review notes, generated source boards, contact sheets, and combat-scale visual evidence. Generated mockups/evidence support visual review only; written docs and task acceptance criteria remain source of truth.
3. Add deterministic export tooling, likely `assets/source/game/v1/export-task-88-directional-actors.mjs`, to convert accepted source boards into cleaned transparent runtime actor PNGs or sprite-frame exports under `public/assets/game/v1/characters/`.
4. Update `app/game/assets/manifest.ts` and `public/assets/game/v1/manifest.json` so the renderer-facing asset contract includes directional actor aliases/frames and no longer depends on rotating single actor PNGs for player/enemy facing.
5. Update render-frame facing metadata so players face from aim direction, enemies face target direction with movement/knockback fallback, and actor entities use direction-specific sprite aliases with render rotation set to `0`. Preserve rotation for projectiles, effects, debris, and markers that should rotate.
6. Update `app/game/rendering/pixi-renderer.ts` so full actor sprites and dense enemy `ParticleContainer` overflow use direction-specific textures. Dense enemy particle layers must remain efficient and should not rotate zombie/brute/runner particles to express facing.
7. Update only current-state docs/records that change: `docs/visual-language.md`, `docs/design/pixi-2d-pivot/README.md`, and `assets/source/game/ATTRIBUTION.md`.
8. Verify with focused asset/rendering tests for directional manifest coverage, runtime files, direction quantization/selection, no player/enemy rotation regression, preserved projectile/effect rotation, and dense-enemy directional rendering. Then run lint, typecheck, full tests, and whitespace/diff check. Record visual review and validation results in Backlog before finalization.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implementation started under the approved TASK-88 plan. Pre-change status showed unrelated `AGENT-SPAWN-NOTES.md` modifications and the TASK-88 Backlog file untracked; these will be left intact unless directly required. Built-in Codex imagegen is available in this session and will be used for replacement directional actor source art.

Supervisor review after initial worker validation found a blocking export defect: several directional actor frames in the contact sheet render tiny because leftover magenta/chroma-key pixels keep the trim bounds too large. The accepted source boards are usable, but the deterministic export cleanup and tests/evidence must be corrected before TASK-88 can be accepted.

Correction complete after supervisor export review: `assets/source/game/v1/export-task-88-directional-actors.mjs` now removes chroma-key spill and trims from meaningful alpha components, dropping detached residual specks before resizing runtime frames. Re-ran `bun assets/source/game/v1/export-task-88-directional-actors.mjs` successfully and visually inspected `assets/source/game/v1/generated/task-88/task-88-directional-actor-contact-sheet.png` plus `assets/source/game/v1/generated/task-88/task-88-combat-scale-directional-preview.png`; P5-P8, P11, and later rows no longer shrink due to trim bounds inflated by source-board residue.

Strengthened `tests/game-assets.test.ts` with directional actor PNG validation for single connected opaque actor content, sane min/max actor bounds, and minimum opaque area so detached chroma-key debris or tiny-frame regressions fail automatically. Validation passed: `bunx vitest run tests/game-assets.test.ts tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. TASK-88 remains In Progress for supervisor review; no final summary written.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented production directional actor sprites for TASK-88. Built-in Codex imagegen produced accepted source boards for P1-P16 players plus zombie, brute, and runner; host and guest remain explicit renderer-facing aliases that share P1/P2 directional source frames. Added `assets/source/game/v1/export-task-88-directional-actors.mjs` to deterministically clean chroma-key source boards, drop detached residue, export transparent 64px directional actor PNGs, update the runtime manifest, and generate contact-sheet plus combat-scale visual evidence under `assets/source/game/v1/generated/task-88/`.

Updated the renderer-facing asset contract with eight actor directions and direction-specific aliases. Render frames now select nearest directional actor frames from player aim and enemy target/movement/knockback facing, while player and enemy render rotations stay at zero. Pixi full sprites and dense enemy ParticleContainer overflow use directional textures without rotation; projectile/effect/debris rotation remains intact.

Supervisor review caught and corrected an initial export defect where residual magenta pixels made some actor frames appear tiny. The export path and asset tests now validate connected opaque actor bounds so detached chroma-key debris and tiny-frame regressions fail. Visual evidence reviewed: `task-88-directional-actor-contact-sheet.png` and `task-88-combat-scale-directional-preview.png`. Validation passed locally: `bun assets/source/game/v1/export-task-88-directional-actors.mjs && bunx vitest run tests/game-assets.test.ts tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
- [x] #7 Task-specific imagegen prompts, source boards, accepted/rejected review notes, and final combat-scale evidence are stored in the task evidence/source directories.
- [x] #8 Final verification includes focused asset/rendering tests plus the repository lint, typecheck, full test suite, and whitespace/diff check, or documents any command that cannot run.
- [x] #9 The final task summary records the generated asset source, deterministic export path, renderer-facing contract changes, visual review outcome, and validation commands.
<!-- DOD:END -->
