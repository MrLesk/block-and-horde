---
id: TASK-70
title: Simplify local ready room flow
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-07 21:10'
updated_date: '2026-05-07 21:31'
labels:
  - gameplay
  - runtime
  - local-coop
  - frontend
  - ux
dependencies: []
references:
  - app/pages/game.vue
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/local-playable-match.ts
  - app/game/hud/hud-state.ts
  - app/components/game/hud/GameHudOverlay.vue
  - tests/game-runtime.test.ts
  - tests/game-local-playable.test.ts
  - tests/game-hud.test.ts
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/hud/hud-state.ts
  - app/game/runtime/index.ts
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/types.ts
  - docs/gameplay.md
  - docs/visual-language.md
  - tests/game-hud.test.ts
  - tests/game-local-playable.test.ts
  - tests/game-runtime.test.ts
priority: high
ordinal: 38000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move local player joining out of the arena overlay and into a pre-arena ready room for the standalone /game route. Players should never choose seats manually. A supported control input automatically claims the next local player square, and a single Enter Arena action should both enter the arena and start the run. Online invite room semantics remain unchanged.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The local /game route shows a pre-arena ready room before mounting or presenting the arena combat view.
- [x] #2 Supported keyboard, mouse, and gamepad input automatically claims the next local player square without asking the player to choose a seat.
- [x] #3 The ready room shows active local player squares plus the next open placeholder up to the sixteen-player cap, using the existing two-row-by-eight full-capacity layout.
- [x] #4 There is one player-facing action for leaving the ready room: Enter Arena. Enter Arena starts the local run and presents the arena, replacing separate start-match/start-run lobby copy for local play.
- [x] #5 The in-arena combat view no longer shows local seat-joining UI or local lobby flow copy once the run has started.
- [x] #6 Canonical docs and focused tests describe and cover the simplified local ready room flow, automatic joining, and unchanged online invite room behavior; lint, typecheck, unit tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a pre-arena ready-room phase to the standalone /game shell. Runtime input starts immediately, but the arena renderer and combat HUD are not presented until the player enters the arena.
2. Extend the runtime input snapshot with device-level input entries so keyboard-left, keyboard-right, mouse, and each gamepad can be assigned independently from simulation player ids while preserving existing player-slot input snapshots.
3. In the ready room, assign each newly active unassigned input device to the next open local player square. The ready room renders active squares plus the next open placeholder up to the sixteen-player cap.
4. Replace local lobby Start Run/Start Match UX with one Enter Arena action. Enter Arena starts the local simulation and mounts the arena; Enter/Space/gamepad Start should trigger the same action after at least one player has joined.
5. Remove local seat-joining UI and local lobby flow copy from the in-arena combat view. Restart from the in-arena flow starts a fresh run with the same active local players.
6. Update canonical docs and focused tests for the ready-room flow, automatic device assignment, Enter Arena behavior, and unchanged online invite-room semantics; run focused tests, lint, typecheck, full tests, whitespace check, smoke /game, then commit and push TASK-70.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented a pre-arena local ready room for /game. Supported keyboard-left, keyboard-right, mouse, and gamepad devices now auto-claim the next local player square, the ready room shows active squares plus the next placeholder up to sixteen players, and Enter Arena is the single action that starts and presents combat. Removed the local in-arena joining overlay, updated HUD lobby copy, and refreshed canonical docs/tests. Validation passed: focused runtime/HUD/local tests, bun run validate, git diff --check, and a headless Chrome smoke test covering initial placeholder, keyboard auto-join, Enter Arena, arena canvas mount, fighting HUD, and no console errors.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
