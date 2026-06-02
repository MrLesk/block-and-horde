---
id: TASK-106.6
title: Retire the PixiJS game-scene renderer after Bevy parity
status: To Do
assignee: []
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:01'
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
  - app/game/rendering/
  - app/components/game/runtime/
  - app/game/assets/
  - public/assets/game/v1/manifest.json
  - tests/
  - docs/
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
- [ ] #1 The active local and online game runtime no longer imports, mounts, or depends on PixiJS for game-scene rendering.
- [ ] #2 PixiJS package dependencies, renderer code, renderer-only tests, and design docs are removed or explicitly archived when no longer needed by the active product.
- [ ] #3 Asset manifest and source attribution remain accurate for Bevy-rendered runtime assets, with no stale PixiJS-only aliases or dead runtime files.
- [ ] #4 Canonical docs no longer describe PixiJS as the game scene renderer and do not preserve dual-renderer fallback language.
- [ ] #5 Full validation passes, including local gameplay, online multi-client smoke, asset checks, lint, typecheck, tests, format/diff checks, and any Bevy-rendering browser smoke required by the preceding tasks.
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
