---
id: TASK-33
title: Tune local co-op camera zoom intensity
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:38'
updated_date: '2026-04-26 10:40'
labels:
  - gameplay
  - rendering
  - tuning
dependencies: []
references:
  - app/game/rendering/render-frame.ts
  - tests/game-rendering.test.ts
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - app/game/rendering/render-frame.ts
  - tests/game-rendering.test.ts
  - docs/gameplay.md
  - docs/visual-language.md
  - app/components/lobby/LobbyShell.vue
  - app/pages/lobby/host.vue
  - 'app/pages/invite/[roomCode].vue'
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Reduce the close-range local co-op camera zoom so the dynamic camera still follows active player spread but does not zoom in too aggressively when players are solo or close together.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local co-op camera still zooms in when active players are close and zooms out when they separate.
- [x] #2 The close-range and solo camera scale is capped at a less aggressive value than the current implementation.
- [x] #3 Focused rendering tests reflect the tuned camera scale and continue to cover close, far, and solo local play.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the TASK-32 camera subject model intact and only tune the zoom constants.
2. Lower the maximum close-range camera scale from the current aggressive cap to a moderate cap that preserves dynamic zoom without making the arena feel cramped.
3. Update focused rendering expectations for close, far, and solo local play.
4. Run focused rendering tests, lint, typecheck, full tests, and whitespace validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reduced the local co-op camera close-range cap from 1.25 to 0.92 and increased subject padding from 6x4.8 world units to 10x7.2 world units. The camera still derives scale from active player spread, but close/solo play is no longer aggressively magnified.

During validation, typecheck exposed missing explicit Vue/Nuxt imports in lobby and invite files. Added direct imports for computed, onMounted, onUnmounted, shallowRef, and useRoute so full validation passes consistently.

Validation passed: bun test tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check; curl -I --max-time 5 http://127.0.0.1:8787/game returned HTTP 200.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Tuned the local co-op camera zoom intensity without changing the TASK-32 camera model. The camera still zooms based on active player spread, but the close/solo cap is now moderate and subject padding is wider, so players do not feel over-magnified when standing near each other.

Updated focused rendering expectations and canonical gameplay/visual-language docs. Also added explicit Vue/Nuxt imports in lobby/invite files after typecheck exposed missing imported symbols during validation.

Validation passed: focused rendering tests, lint, typecheck, full test suite, whitespace check, and local /game HTTP smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
