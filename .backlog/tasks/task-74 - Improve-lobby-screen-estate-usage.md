---
id: TASK-74
title: Improve lobby screen estate usage
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-08 18:01'
updated_date: '2026-05-08 18:05'
labels:
  - frontend
  - lobby
  - ux
dependencies: []
references:
  - app/components/lobby/LobbyShell.vue
  - tests/public-lobby.test.ts
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - docs/gameplay.md
  - docs/visual-language.md
  - tests/public-lobby.test.ts
priority: medium
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Redesign the lobby shell composition so the player roster uses the available screen space better. The current host lobby leaves most of the player panel empty and gives the intro copy too much visual weight compared with the actual lobby controls and player grid.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Lobby places the player roster as the primary large surface instead of a narrow side panel with tiny player squares.
- [x] #2 The first sixteen player slots can read as two rows of eight on desktop without cramped text or excessive empty panel space.
- [x] #3 Host/invite status, room code, message, Start Game, and invite/host actions remain visible without recreating separate online/offline panels.
- [x] #4 The layout remains responsive on mobile and desktop, with no overlapping or clipped text in player squares or buttons.
- [x] #5 Focused tests and docs are updated if needed; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Rework `app/components/lobby/LobbyShell.vue` so the top area is a compact room header/status/action strip and the player roster becomes the main wide surface.
2. Size the roster grid with stable responsive tracks: one placeholder when empty, active players plus one placeholder below sixteen, and up to two desktop rows of eight readable square tiles.
3. Keep the unified player model from TASK-73 intact: no local/online split panels, same overflow affordance and full list behavior.
4. Tighten tile typography and copy so names, badges, and device/detail text fit without truncating into unreadable fragments.
5. Update focused public-lobby assertions and canonical visual/gameplay docs only where the layout rules changed.
6. Validate with focused tests, lint, typecheck, full tests, whitespace check, and a local rendered lobby smoke before committing/pushing TASK-74.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reworked the lobby shell from a two-panel hero/sidebar composition into a compact command/status strip plus a full-width player roster. The player grid now uses responsive 2/4/8-column tracks with larger stable square tiles so the first sixteen players can read as two desktop rows of eight without splitting local and online players.

Validation passed: `bun test tests/public-lobby.test.ts`; local SSR smoke of `http://127.0.0.1:8787/lobby/host` confirmed the compact header and full-width `lg:grid-cols-8` roster; `bun run lint`; `bun run typecheck`; `bun run test` with 18 files / 154 tests; `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Improved lobby screen estate usage by making the player roster the primary surface. The room intro/status/actions now live in a compact top strip, and the roster spans the page with larger stable square tiles using responsive 2/4/8-column tracks. The unified player model and overflow affordance remain unchanged.

Updated gameplay and visual-language docs to state that the roster is the primary lobby surface and that sixteen preview players use a desktop two-row grid. Added focused public-lobby assertions for the eight-column roster and tile minimum size.

Validation passed: focused public-lobby test, lint, typecheck, full unit suite, whitespace check, and local `/lobby/host` SSR smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
