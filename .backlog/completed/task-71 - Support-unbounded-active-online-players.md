---
id: TASK-71
title: Support unbounded active online players
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-08 14:38'
updated_date: '2026-05-08 15:10'
labels:
  - multiplayer
  - runtime
  - frontend
  - ux
  - simulation
dependencies: []
references:
  - app/game/multiplayer/protocol.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - app/components/lobby/LobbyShell.vue
  - server/cloudflare/signaling/protocol.ts
  - server/cloudflare/signaling/room.ts
  - app/game/simulation/types.ts
  - app/game/simulation/simulation-core.ts
  - tests/game-multiplayer-protocol.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-multiplayer-session.test.ts
  - tests/signaling-room.test.ts
documentation:
  - docs/gameplay.md
  - docs/protocol.md
  - docs/simulation.md
  - docs/stack.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/components/lobby/LobbyShell.vue
  - app/game/hud/hud-state.ts
  - app/game/multiplayer/protocol.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - app/game/multiplayer/signaling.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - app/game/runtime/index.ts
  - app/game/runtime/local-playable-match.ts
  - app/game/runtime/types.ts
  - app/game/simulation/simulation-core.ts
  - app/game/simulation/types.ts
  - app/pages/index.vue
  - 'app/pages/invite/[roomCode].vue'
  - docs/gameplay.md
  - docs/protocol.md
  - docs/setup.md
  - docs/simulation.md
  - docs/stack.md
  - docs/visual-language.md
  - server/cloudflare/signaling/protocol.ts
  - server/cloudflare/signaling/room-durable-object.ts
  - server/cloudflare/signaling/room.ts
  - tests/game-multiplayer-protocol.test.ts
  - tests/game-multiplayer-room.test.ts
  - tests/game-multiplayer-session.test.ts
  - tests/game-rendering.test.ts
  - tests/public-lobby.test.ts
  - tests/signaling-room.test.ts
priority: high
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update multiplayer so online rooms are no longer limited to host plus one guest. The host can open a lobby with zero local fighters, every online joiner becomes an active combat player with a generated player id, and Start Game can begin the room even when the host computer is only watching. Lobby UI should show the first sixteen players and expose overflow as +X online players with a full player list panel. Keep player-facing copy simple: use Start Game, not observer/spectator mode language.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Online room identity and gameplay state use generated player ids for remote players instead of the fixed player1/player2-only contract.
- [x] #2 A host-created online lobby starts without requiring a host-controlled fighter and can accept online joiners immediately.
- [x] #3 Every accepted online joiner is an active combat player for the run; the room does not reject additional joiners because a gameplay seat is full.
- [x] #4 The online lobby shows up to sixteen player squares and, when more than sixteen online players are present, shows a +X online players overflow control that opens the full joined-player list.
- [x] #5 The host primary action is labeled Start Game and can start the match with any number of online active players, including zero local host players.
- [x] #6 Combat presentation does not depend on a combat HUD roster for player state; player life, weapon, and ammo remain available above each player in the arena.
- [x] #7 Canonical multiplayer/gameplay/protocol docs and focused tests cover generated online player ids, no fixed online seat cap, zero-host-player start, lobby overflow, and unchanged host-authoritative/WebRTC-signaling architecture; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace fixed online seat semantics with generated online player ids and update simulation types so runtime registries can address arbitrary player ids.
2. Update signaling room state to track unbounded guests, route WebRTC messages by peer id, and assign each online joiner a generated active player id.
3. Update host/guest peer sessions and room clients to maintain many online players, allow zero host-local fighters, and broadcast lobby/match state to every active peer.
4. Redesign lobby player presentation around a 16-square preview plus overflow player list, with host action labeled Start Game.
5. Move combat player info expectations to above-player rendering, update canonical docs, and refresh focused tests before validation.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented unbounded online active player support with generated online player ids, many-guest signaling/session routing, zero-host-player online lobby start, 16-player lobby preview with overflow full list, and above-player life/weapon/ammo combat presentation. Updated canonical gameplay, protocol, stack, simulation, setup, and visual-language docs. Verified with lint, typecheck, full Vitest suite, whitespace check, and a local Worker SSR smoke of /lobby/host confirming Start Game, Online Players, and the empty placeholder render.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
