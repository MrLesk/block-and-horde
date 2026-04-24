---
id: TASK-14
title: Create the initial visual language and asset pipeline
status: Done
assignee:
  - Worker TASK-14
created_date: '2026-04-24 20:06'
updated_date: '2026-04-24 21:08'
labels:
  - art
  - assets
  - rendering
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 6500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Define and create the first coherent visual direction for Block & Horde and the asset workflow needed by the game renderer. The result should support a 2D top-down game with a modern blocky arena style without copying protected Boxhead assets.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A canonical visual direction document or section exists under docs/ and defines the first playable art style, camera feel, readability goals, and asset constraints.
- [x] #2 The repo has a clear location and naming convention for source assets, generated runtime assets, and attribution or license notes.
- [x] #3 Initial placeholder or production-ready assets exist for the player, enemies, projectiles, pickups, arena objects, breakables, explosions, and UI markers needed by the first playable combat loop.
- [x] #4 The asset workflow supports PixiJS-friendly runtime loading through atlases or another documented package format.
- [x] #5 The visual direction avoids using original Boxhead assets or protected branding while preserving the intended top-down cooperative arena feel.
- [x] #6 Renderer or game tasks can consume the assets without hard-coding file paths throughout the codebase.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context Hunter classification: L1 (bounded documentation, static asset, and manifest/test work). Closest local patterns are canonical docs under docs/ and lightweight Vitest repository-shape tests in tests/bootstrap.test.ts; no existing asset pipeline exists yet, so this task establishes the first convention without touching runtime shell/pages.

Plan:
1. Create a canonical docs/visual-language.md covering first playable art style, camera/readability, asset constraints, source/runtime locations, naming, license notes, and PixiJS loading contract.
2. Add owned source and runtime asset directories with original non-Boxhead SVG placeholder assets for players, enemies, projectiles, pickups, arena objects, breakables, explosions, and UI markers.
3. Add a PixiJS-friendly manifest under public/assets/game/ plus a small app/game/assets module that centralizes the manifest path and bundle names for renderer tasks.
4. Add a focused Vitest check that validates manifest paths and asset coverage instead of relying on scattered hard-coded paths.
5. Run pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare or pnpm validate, then check acceptance criteria/DoD and finalize TASK-14 if satisfied.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the visual language and asset pipeline in TASK-14-owned files: docs/visual-language.md, assets/source/game/*, public/assets/game/v1/*, app/game/assets/manifest.ts, and tests/game-assets.test.ts. Validation results: pnpm lint passed, pnpm typecheck passed, pnpm test passed, and pnpm validate:cloudflare passed. An initial validate:cloudflare run hit a transient Nuxt generated client manifest ENOENT during build; rerunning build:cloudflare and then validate:cloudflare succeeded without code changes.

Supervisor review revision: removed future/optional-alternative framing from docs/visual-language.md. The PixiJS loading section now states the current runtime SVG package format and stable alias/bundle contract; license text now describes current attribution records without future asset language. Validation after the revision passed: pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added docs/visual-language.md as the canonical first playable visual direction, covering art style, camera feel, readability, asset constraints, current source/runtime locations, naming, licensing, and PixiJS loading.
- Added original project-owned SVG placeholder source/runtime assets for players, enemies, projectiles, pickups, arena objects, breakables, explosion/hit effects, and UI markers.
- Added public/assets/game/v1/manifest.json plus app/game/assets/manifest.ts so renderer work consumes a centralized PixiJS bundle and aliases instead of scattering asset paths.
- Added tests/game-assets.test.ts to validate first-playable bundle coverage, manifest aliases, source attribution files, and runtime file existence.
- Revised docs/visual-language.md after supervisor review to remove future/optional-alternative framing and keep the document in current-state canonical language.

Validation:
- pnpm lint
- pnpm typecheck
- pnpm test
- pnpm validate:cloudflare

Notes:
- No original Boxhead assets, protected branding, or third-party art were used.
- No commit was created.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
