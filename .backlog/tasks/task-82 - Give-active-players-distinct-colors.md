---
id: TASK-82
title: Give active players distinct colors
status: Done
assignee:
  - Codex
created_date: '2026-05-10 16:19'
updated_date: '2026-05-10 16:24'
labels:
  - rendering
  - lobby
dependencies: []
documentation:
  - docs/visual-language.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - app/game/rendering/player-colors.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - app/game/rendering/types.ts
  - docs/visual-language.md
  - tests/game-rendering.test.ts
priority: medium
ordinal: 52000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Ensure player identity colors are assigned distinctly for the first sixteen active player slots so small local or remote groups do not produce duplicate-looking player models. Later player slots may reuse the same color families with deterministic shade variations.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The first sixteen active player slots render with visually distinct player colors.
- [x] #2 Player slots beyond sixteen use deterministic shade variants of the same color families.
- [x] #3 Player color assignment is stable for a given render frame ordering and does not collapse local guests into one shared guest color.
- [x] #4 Canonical visual documentation describes the first-sixteen distinct color rule.
- [x] #5 Rendering tests cover the distinct-color assignment.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a render-facing player color index based on active player order so local and remote players do not collapse into host/guest colors.
2. Centralize player presentation colors in the rendering layer with sixteen visually distinct base colors and deterministic shade variants for later slots.
3. Update the Three.js player model creation to use the assigned presentation colors for body/accent materials.
4. Update canonical visual-language docs to describe the first-sixteen distinct color rule.
5. Add rendering tests for first-sixteen uniqueness and beyond-sixteen deterministic shade behavior, then run validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented active-roster player color assignment through render entities, shared palette helper, lobby player-card styling, renderer materials, docs, and rendering tests. Targeted rendering test passed: bunx vitest run tests/game-rendering.test.ts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented shared player identity colors for lobby and combat presentation. Render frames now carry an active-roster player color index, Three.js player models use a sixteen-color high-contrast palette with deterministic shade variants after the first cycle, and player scene signatures include the color index so material changes rebuild correctly. Lobby player cards now use the same palette for their border, background, and swatch, and docs record the first-sixteen distinct color rule.

Validation passed: bunx vitest run tests/game-rendering.test.ts; bun run lint; bun run typecheck; bunx vitest run; bun run test.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
