---
id: TASK-69
title: Support sixteen local players
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-07 17:36'
updated_date: '2026-05-07 17:50'
labels:
  - gameplay
  - runtime
  - local-coop
  - hud
  - frontend
dependencies: []
references:
  - app/game/simulation/types.ts
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/local-playable-match.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/hud/hud-state.ts
  - app/components/game/hud/GameHudOverlay.vue
  - tests/game-runtime.test.ts
  - tests/game-local-playable.test.ts
  - tests/game-hud.test.ts
documentation:
  - docs/gameplay.md
  - docs/protocol.md
  - docs/visual-language.md
priority: high
ordinal: 37000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Expand the standalone local /game route from four same-screen players to sixteen local player seats. The local cap counts every local input type: two keyboard seats, one mouse-only seat, and gamepad seats. Online invite rooms remain unchanged as host plus one remote guest for this task. The local lobby should show seat squares progressively: zero active players shows one open placeholder; one active player shows that player plus one open placeholder; the pattern continues until all sixteen seats are active, arranged as two rows of eight squares when enough seats are visible.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local /game route can represent player1 through player16 as valid local simulation/runtime player ids without changing online signaling or multiplayer room seat semantics.
- [x] #2 The local lobby renders compact seat squares progressively, showing only active seats plus the next open placeholder until the sixteen-seat cap is reached, with a two-row-by-eight layout at full capacity.
- [x] #3 Runtime input supports two keyboard seats, one separate mouse-only seat, and gamepads claiming local seats up to the sixteen-player cap through the same input snapshot and simulation command path.
- [x] #4 The combat HUD no longer depends on four corner player panels and remains readable with up to sixteen active local players.
- [x] #5 Canonical docs describe the local sixteen-player cap, keyboard/mouse/gamepad controls, lobby seat behavior, and unchanged online two-seat scope.
- [x] #6 Focused runtime, local-playable, HUD, and simulation tests cover sixteen-player local ids, progressive lobby seats, mouse-only input, and unchanged online semantics; lint, typecheck, unit tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Introduce a shared local player list for player1 through player16 and use it across simulation, runtime, local lobby, and tests instead of four-player literals.
2. Generate local playable simulation registrations and spawn positions for all sixteen local seats while preserving online multiplayer protocol semantics as host player1 plus optional remote player2.
3. Refactor runtime input around the sixteen local seats: player1/player2 keep keyboard controls, player3 adds mouse-only controls, and browser gamepads 1-16 map to players 1-16 through the existing snapshot/command path.
4. Replace the four-corner combat HUD assumption with scalable compact player status suitable for up to sixteen players, keeping critical in-world health/weapon cues readable.
5. Update the local lobby to render active seats plus the next open placeholder until the cap is reached, using a two-row-by-eight square grid at full capacity.
6. Update canonical docs and focused tests for local sixteen-player support, progressive lobby seats, mouse-only controls, and unchanged online scope; run lint, typecheck, full unit tests, whitespace check, and commit/push TASK-69 when validation passes.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Expanded the standalone local /game route to support player1 through player16 while leaving online invite rooms as host player1 plus optional remote player2. Simulation and runtime player ids now derive from the shared sixteen-player list; local playable configs can run empty, partial, or sixteen-player local matches; the runtime now includes player3 mouse-only controls and gamepad slots through player16.

Updated the local lobby so it starts with no active players and renders active player squares plus the next open placeholder, scaling to a two-row-by-eight grid at full capacity. Replaced the four-corner combat HUD with a compact scalable roster for active players, while retaining in-world health/weapon cues.

Updated canonical gameplay, protocol, and visual-language docs plus focused runtime, local-playable, and HUD tests. Validation passed: focused tests, lint, typecheck, full test suite, whitespace check, and local /game HTTP smoke at http://127.0.0.1:8787/game.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
