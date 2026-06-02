---
id: TASK-106.6
title: Retire the PixiJS game-scene renderer after Bevy parity
status: Done
assignee:
  - '@Codex'
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 20:07'
labels:
  - bevy
  - renderer
  - cleanup
  - pixijs
dependencies:
  - TASK-106.5
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - docs/setup.md
modified_files:
  - package.json
  - bun.lock
  - app/game/rendering/index.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - app/components/game/runtime/BevyPresentationProofHarness.vue
  - tests/game-rendering.test.ts
  - tests/bootstrap.test.ts
  - tests/game-assets.test.ts
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
  - docs/design/pixi-2d-pivot/README.md
  - assets/source/game/ATTRIBUTION.md
parent_task_id: TASK-106
priority: high
ordinal: 128000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Remove or retire PixiJS as the active game-scene runtime after the Bevy-rendered path proves local and online parity. This final slice should not leave a player-facing dual renderer, compatibility fallback, or obsolete PixiJS runtime code. Keep any non-game website/lobby dependencies only if they are actually used and documented; otherwise remove PixiJS dependency and stale renderer tests/docs/assets that only existed for the old renderer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The active local and online game runtime no longer imports, mounts, or depends on PixiJS for game-scene rendering.
- [x] #2 PixiJS package dependencies, renderer code, renderer-only tests, and design docs are removed or explicitly archived when no longer needed by the active product.
- [x] #3 Asset manifest and source attribution remain accurate for Bevy-rendered runtime assets, with no stale PixiJS-only aliases or dead runtime files.
- [x] #4 Canonical docs no longer describe PixiJS as the game scene renderer and do not preserve dual-renderer fallback language.
- [x] #5 Full validation passes, including local gameplay, online multi-client smoke, asset checks, lint, typecheck, tests, format/diff checks, and any Bevy-rendering browser smoke required by the preceding tasks.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep `app/game/rendering` as the shared presentation data layer for Bevy-facing frame construction, camera math, pointer world conversion, interpolation, and effect derivation, but remove the Pixi-specific `pixi-renderer.ts` runtime and its active exports.
2. Remove the `pixi.js` package dependency and lockfile entries, then update bootstrap and runtime boundary tests to assert that active runtime/package code has no Pixi dependency.
3. Rewrite `tests/game-rendering.test.ts` around shared render-frame mapping, camera/pointer helpers, effect derivation, presentation boundary checks, and explicit absence of active Pixi renderer code instead of mocked Pixi lifecycle behavior.
4. Update asset tests and canonical docs so runtime aliases are described as Bevy presentation assets, canonical docs no longer describe PixiJS as the game scene renderer or migration residue, and any old Pixi design reference is clearly archived/non-runtime rather than product guidance.
5. Run targeted tests plus full validation gates (`typecheck`, `lint`, full tests, `format:check`, multi-client smoke, browser Bevy canvas smoke), finalize the Backlog task, stage only task files, commit directly on `main`, and push to `origin/main`.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Context discovery: `app/game/rendering` contains both obsolete Pixi runtime code and still-needed shared presentation helpers. The Bevy runtime shells and input code still depend on `buildGameRenderFrame`, `GameRenderFrameBuffer`, `GameRenderCamera`, `viewportPointerWorldPoint`, and related types, so this task should remove only `pixi-renderer.ts`, Pixi exports, and Pixi dependency/tests/docs while keeping the shared render-frame module.

Removed the PixiJS game-scene renderer implementation and stopped exporting the Pixi renderer factory from the shared rendering module. The shared `app/game/rendering` package now keeps Bevy-facing frame construction, camera, effect, and pointer/world conversion helpers only.

Removed the `pixi.js` package dependency through Bun and updated package/lockfile checks. Deleted the now-unreachable `BevyPresentationProofHarness.vue` so the old opt-in proof route scaffolding does not remain as stale player-facing renderer infrastructure.

Updated renderer tests to cover the shared Bevy presentation frame contract and explicit absence of active Pixi renderer code/dependency instead of mocked Pixi lifecycle behavior. Updated asset/docs wording so runtime aliases are Bevy presentation-facing and the old design reference is clearly archived.

Validation passed: `bunx vitest run tests/game-rendering.test.ts tests/bootstrap.test.ts tests/game-assets.test.ts`; `bun run typecheck`; `bun run lint`; `bun run test`; `bun run format:check`; `bun run validate:multi-client -- --url http://127.0.0.1:8787 --timeout 60000`; in-app browser smoke on `/game` selected a local fighter, entered the arena, and observed one visible Bevy presentation canvas sized 523x845; `bun run build` passed. Build emitted existing Nuxt/Tailwind sourcemap warnings and the known `node:fs/promises` browser externalization warning, but exited successfully.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
PixiJS is no longer part of the active game-scene runtime. The Pixi renderer file and stale proof harness component were removed, `app/game/rendering` now exports only shared Bevy-facing frame/camera/pointer helpers, and `pixi.js` was removed from `package.json` and `bun.lock`.

Tests now assert the active runtime/package code has no Pixi renderer dependency while preserving coverage for render-frame mapping, terrain variants, directional actors, transient effects, focused-player UI, and camera/pointer math. Canonical docs describe Bevy as the active game-scene runtime, asset tests describe aliases as Bevy presentation-facing, and the old design reference is marked as archived evidence.

Validation passed: targeted rendering/package/asset tests, `bun run typecheck`, `bun run lint`, `bun run test`, `bun run format:check`, multi-client smoke, in-app browser Bevy canvas smoke on `/game`, and `bun run build`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
