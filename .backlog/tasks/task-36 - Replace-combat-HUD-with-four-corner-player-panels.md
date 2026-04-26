---
id: TASK-36
title: Replace combat HUD with four-corner player panels
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:53'
updated_date: '2026-04-26 11:01'
labels:
  - gameplay
  - hud
  - frontend
dependencies:
  - TASK-35
references:
  - app/game/hud/hud-state.ts
  - app/components/game/hud/GameHudOverlay.vue
  - tests/game-hud.test.ts
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - app/components/game/hud/GameHudOverlay.vue
  - app/game/hud/hud-state.ts
  - app/game/hud/index.ts
  - docs/gameplay.md
  - docs/visual-language.md
  - tests/game-hud.test.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the current large lower HUD blocks with minimal four-corner player panels that show each active player's life bar, character indicator, and current weapon icon. Player 1 occupies the top-left corner, player 2 the top-right corner, player 3 the bottom-left corner, and player 4 the bottom-right corner.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The combat HUD renders active player status in the four corners, with player1 top-left and player2 top-right.
- [x] #2 Each player panel shows a minimal life bar, character indicator, current weapon icon, and essential ammo/readiness state without large card-like life/weapon boxes.
- [x] #3 When two or more local players are active, each active player has visible weapon information instead of only player1.
- [x] #4 The match flow controls and room/pressure info remain available without visually crowding the player corner HUD.
- [x] #5 HUD state/component tests and docs cover the four-corner minimal HUD behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend HUD state with per-player corner placement and compact weapon/icon metadata for all active players.
2. Replace the lower player/weapon card area in GameHudOverlay with four-corner minimal player panels while keeping match flow controls and room pressure/status readable.
3. Keep player1 top-left, player2 top-right, player3 bottom-left, player4 bottom-right; each panel shows character indicator, life bar, current weapon icon, ammo/readiness, and revive state when needed.
4. Update HUD tests and gameplay/visual-language docs, then run focused HUD tests plus full validation and commit TASK-36.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced the previous lower player cards and single local weapon panel with compact corner-anchored player panels. Player1 maps top-left, player2 top-right, player3 bottom-left, and player4 bottom-right. Each active panel shows character icon, health bar, current weapon icon, ammo/readiness, and revive progress when relevant.

Kept match status, wave, pressure, score/time, pause action, flow modal, and room health available as compact center/top or center/bottom overlays so they do not crowd the player corners.

Validation passed: bun test tests/game-hud.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check; curl -I --max-time 5 http://127.0.0.1:8787/game returned HTTP 200.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the combat HUD with minimal four-corner player panels. HUD state now records each player corner and weapon kind; the overlay renders active players in fixed corners with character icons, life bars, weapon icons, ammo/readiness, and revive progress when relevant. Player1 is top-left, player2 top-right, player3 bottom-left, and player4 bottom-right.

Removed the old large lower player cards and the single player1-only weapon box, so multiple active players each expose their own current weapon state. Match flow controls, pressure/status, score/time, room health, and modal flow actions remain available in compact overlays. Updated gameplay and visual-language docs plus HUD tests.

Validation passed: focused HUD tests, lint, typecheck, full test suite, whitespace check, and local /game HTTP smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
