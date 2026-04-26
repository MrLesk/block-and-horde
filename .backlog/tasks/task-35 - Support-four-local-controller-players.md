---
id: TASK-35
title: Support four local controller players
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:53'
updated_date: '2026-04-26 10:58'
labels:
  - gameplay
  - runtime
  - local-coop
dependencies: []
references:
  - app/game/simulation/types.ts
  - app/game/simulation/simulation-core.ts
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/local-playable-match.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - tests/game-runtime.test.ts
  - tests/game-local-playable.test.ts
documentation:
  - docs/gameplay.md
  - docs/protocol.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/hud/hud-state.ts
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/local-playable-match.ts
  - app/game/runtime/types.ts
  - app/game/simulation/simulation-core.ts
  - app/game/simulation/types.ts
  - docs/gameplay.md
  - docs/protocol.md
  - tests/game-local-playable.test.ts
  - tests/game-runtime.test.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Allow the same-screen local /game route to activate up to four local players from connected gamepads while preserving the existing online signaling model as a two-seat host-plus-guest room. Local player 1 and player 2 keep the existing keyboard support; player 3 and player 4 are gamepad-only local seats.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The simulation supports player1 through player4 as valid local player ids and can build local playable configurations from any active subset that includes player1.
- [x] #2 Runtime gamepad input maps gamepads 1-4 to player1-player4 with movement, aim, fire, weapon switching, and start requests.
- [x] #3 The local lobby can activate player2-player4 before match start when their assigned gamepad produces activity, and starts/restarts simulations using only active local players.
- [x] #4 Focused runtime, local-playable, and simulation tests cover four-player local activation and input.
- [x] #5 Docs describe same-screen local play as supporting up to four local players with controllers while online rooms remain host plus one guest.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend local simulation/runtime player ids to player1-player4 while keeping multiplayer protocol seats limited to player1/player2.
2. Add player3/player4 local playable registrations and gamepad input slots; keep keyboard bindings only for player1/player2.
3. Update /game local lobby activation and restart/start paths so player2-player4 can join from their assigned gamepads before start.
4. Update focused runtime/local-playable tests and gameplay/protocol docs, then run validation and commit TASK-35 before starting HUD work.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Extended local simulation/runtime ids to player1-player4 while leaving multiplayer signaling/protocol seats as player1/player2. Player3/player4 are available to the local /game route only and do not create additional online signaling seats.

Added player3/player4 local playable registrations and runtime gamepad slots. Gamepads 1-4 now map to players 1-4; player1/player2 keep existing keyboard support, while player3/player4 are gamepad-only local seats. The /game local lobby can activate player2-player4 before match start from input activity and restarts simulations with the current active local seat set.

Validation passed: bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts; bun run typecheck; bun run lint; bun run test; git diff --check; curl -I --max-time 5 http://127.0.0.1:8787/game returned HTTP 200.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added four-player same-screen local support for /game without changing the online room protocol. Simulation/runtime player ids now include player1 through player4, local playable config can build active subsets including player3/player4, and runtime gamepad polling maps gamepads 1-4 to players 1-4. Player1/player2 retain keyboard controls; player3/player4 are gamepad-only local seats.

Updated the local lobby so inactive player2-player4 seats can join from assigned input before match start, and start/restart use only active local players. HUD state labels now know player3/player4, and docs clarify that online invite rooms remain host plus one guest while standalone local /game supports up to four same-screen players.

Validation passed: focused runtime/local-playable tests, typecheck, lint, full test suite, whitespace check, and local /game HTTP smoke.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
