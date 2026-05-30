---
id: TASK-89
title: Keep lobby local control placeholders stable when players join
status: Done
assignee:
  - Codex
created_date: '2026-05-13 08:40'
updated_date: '2026-05-30 15:10'
labels:
  - lobby
  - ui
  - tests
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - app/pages/lobby/host.vue
  - app/components/lobby/LobbyShell.vue
  - app/components/lobby/lobby-fixtures.ts
  - app/components/lobby/local-seat-assignment.ts
  - tests/lobby-local-seat-assignment.test.ts
  - tests/public-lobby.test.ts
  - docs/gameplay.md
priority: high
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the host lobby local-seat behavior so using WASD, arrows, mouse, or a gamepad highlights the matching control placeholder instead of always occupying the first open local slot. The first four local boxes remain the canonical WASD, arrows, mouse, and first-gamepad choices; additional gamepads fill the later gamepad placeholders before they use any still-open primary-control placeholder. The lobby should also show valid player sprites after the directional actor asset change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 When the host joins with WASD, arrows, mouse, or the first gamepad, the occupied local card appears in the matching first-four lobby position instead of whichever local position is first open.
- [x] #2 Additional gamepads occupy the later gamepad placeholders before any still-open WASD, arrows, or mouse placeholder is used.
- [x] #3 Removing a local player reopens that same control placeholder and allows the matching control to highlight it again on rejoin.
- [x] #4 The lobby local and remote player cards use existing runtime actor image paths so occupied cards do not show broken image placeholders after the directional actor sprite change.
- [x] #5 Focused tests cover the local control seat selection order, placeholder preservation, remove/rejoin behavior, and current lobby sprite paths.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a small lobby-local seat assignment module so WASD, arrows, mouse, and gamepad devices map to canonical local player slots deterministically and can be unit tested outside the Vue page.
2. Update `app/pages/lobby/host.vue` to use that assignment logic when syncing runtime input devices: WASD -> P1, arrows -> P2, mouse -> P3, first gamepad -> P4, later gamepads -> later gamepad slots before primary slots.
3. Update `app/components/lobby/LobbyShell.vue` so occupied local seats keep rendering the matching input glyph instead of swapping to stale player image paths; keep online roster images on current directional actor paths.
4. Add focused tests covering canonical local slot assignment, gamepad ordering, remove/rejoin behavior, and current lobby sprite paths.
5. Run `bun run lint`, `bun run typecheck`, `bun run test`, `bun run build`, and `bun run format:check`; update the Backlog task with checked acceptance criteria and final notes before committing and pushing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented canonical local lobby slot assignment with fixed WASD/arrows/mouse slots and gamepad-first overflow ordering for gamepad seats. Occupied local cards now keep rendering their control glyphs instead of using stale actor image paths. Updated the dense lobby fixture to mirror the canonical slot model. Validation passed: bunx vitest run tests/lobby-local-seat-assignment.test.ts tests/public-lobby.test.ts; bun run lint; bun run typecheck; bun run test; bun run build; bun run format:check. Visual check passed via local Chrome screenshot of http://127.0.0.1:8787/lobby/host?fixture=dense-lobby.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed the host lobby local-seat model so WASD, arrows, mouse, and gamepad inputs claim stable canonical local slots instead of the first open slot. P1/P2/P3 are reserved for WASD, arrows, and mouse; P4 onward are gamepad slots, with extra gamepads only falling back to still-open primary-control slots after gamepad slots are full.

Updated the lobby UI so occupied local cards keep showing the matching control glyph rather than swapping to stale actor image paths, and updated remote roster sprites to current directional actor PNG paths. The dense lobby fixture and gameplay documentation now match the canonical slot model.

Added focused unit tests for local seat assignment, remove/rejoin behavior, gamepad ordering, and lobby source checks for current sprite paths. Validation passed: focused lobby tests, lint, typecheck, full tests, production build, and format check. A local Chrome screenshot of the dense host lobby verified the control cards render without broken images.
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
