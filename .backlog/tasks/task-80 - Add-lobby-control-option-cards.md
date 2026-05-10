---
id: TASK-80
title: Add lobby control option cards
status: Done
assignee: []
created_date: '2026-05-10 16:04'
updated_date: '2026-05-10 16:10'
labels:
  - lobby
  - ui
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - docs/gameplay.md
  - docs/visual-language.md
  - tests/public-lobby.test.ts
priority: medium
ordinal: 50000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update the host lobby player roster empty state so players see the available local control setups and the invite path before anyone has joined. The cards should match the existing Block & Horde lobby visual language and avoid exposing networking internals.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The host lobby shows distinct unclaimed cards for WASD + left Shift, arrows + right Shift, mouse + Space, joystick/gamepad, and inviting friends when fewer than sixteen players are active.
- [x] #2 The invite card uses player-facing language and a globe visual indicator without exposing transport or backend terminology.
- [x] #3 The existing active-player tiles, overflow list, and Start Game availability continue to work with local and online players.
- [x] #4 Tests cover the lobby shell copy and control-card surface.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace the generic open lobby placeholder with ordered control option cards for WASD, arrows, mouse, joystick, and invite.
2. Keep active player tiles, overflow behavior, and Start Game gating intact.
3. Update canonical lobby/visual-language docs and public-surface tests.
4. Validate with focused lobby tests, lint, typecheck, unit tests, and browser inspection.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the cards inside the existing LobbyShell roster grid. The invite card remains last and uses player-facing copy with a globe icon. Browser inspection at http://127.0.0.1:8787/lobby/host verified the five-card desktop layout and caught/fixed clipped key labels.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Updated the host lobby empty roster from one generic placeholder into ordered control option cards for WASD + left Shift, arrows + right Shift, mouse + Space/right click, joystick, and inviting friends. The cards reuse the existing lobby roster surface, keep active player tiles and overflow behavior intact, and keep invite language player-facing with a globe visual.

Updated gameplay and visual-language docs to describe the host-lobby control-card surface. Added public lobby test expectations for the new control-card copy. Validation passed: focused public lobby test, lint, typecheck, full unit suite, and browser inspection of /lobby/host.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
