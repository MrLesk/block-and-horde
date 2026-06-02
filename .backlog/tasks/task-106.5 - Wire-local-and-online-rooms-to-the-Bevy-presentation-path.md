---
id: TASK-106.5
title: Wire local and online rooms to the Bevy presentation path
status: Done
assignee:
  - Codex
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:58'
labels:
  - bevy
  - renderer
  - multiplayer
  - runtime
dependencies:
  - TASK-106.4
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
  - docs/gameplay.md
  - docs/protocol.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/components/game/runtime/OnlineHostRuntimeShell.vue
  - app/components/game/runtime/OnlineGuestRuntimeShell.vue
  - app/game/bevy-core/bevy-game-scene-renderer.ts
  - app/game/bevy-core/bevy-presentation-proof-renderer.ts
  - app/game/bevy-core/index.ts
  - tests/bevy-presentation-proof.test.ts
  - tests/game-runtime.test.ts
  - tests/game-rendering.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
parent_task_id: TASK-106
priority: high
ordinal: 127000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the Bevy-rendered presentation the active path for both Local Quick Play and browser-created online rooms after the renderer is capable of showing arena, actors, effects, and in-world HUD. Preserve the existing gameplay authority model: local play uses a browser-local Bevy authority, online hosts own the Bevy gameplay instance, guests send input through Lightyear raw links, and Cloudflare remains signaling only. Camera behavior must follow only players controlled on the same computer.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local Quick Play mounts the Bevy-rendered presentation path and preserves local same-computer player input, start-run, restart, pause/leave, camera framing, HUD, and cleanup behavior.
- [x] #2 Online host rooms mount the Bevy-rendered presentation path while keeping host-owned Bevy gameplay, binary Lightyear state traffic, same-computer local fighters, invited fighters, and lobby handoff intact.
- [x] #3 Online guest rooms mount the Bevy-rendered presentation path while preserving guest input selection, prediction/interpolation expectations, guest-local camera ownership, restart back to lobby, and leave behavior.
- [x] #4 Camera framing follows only fighters controlled from the current browser/computer, not remote invited fighters controlled elsewhere.
- [x] #5 Multi-client smoke or equivalent browser validation proves host and guest can start, move, shoot/place buildables, restart, and return to lobby through the Bevy presentation path.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a Bevy-backed live scene renderer adapter in `app/game/bevy-core/` that implements the existing `GameSceneRenderer` shape: mount the Bevy presentation canvas, accept authoritative `SimulationSnapshot` plus events/local ids/player labels, update arena objects and combat snapshot data, return a `GameRenderFrame` for camera/input/smoke compatibility, and expose resize/destroy.
2. Switch Local Quick Play, online host, and online guest runtime shells to mount the Bevy live scene renderer while preserving their existing gameplay/input loops, Lightyear traffic, prediction/interpolation smoothing, camera target/subject selection, HUD/audio overlays, restart/leave/lobby behavior, and cleanup.
3. Keep PixiJS renderer code in place for `TASK-106.6`, but remove the player-facing proof query branch once the live Bevy renderer is active so there is no player-facing dual renderer fallback in this slice.
4. Update focused runtime/renderer tests to prove the live shells import the Bevy renderer, Bevy renderSnapshot forwards arena/combat snapshots/events, camera framing uses only same-computer player ids, and the previous Pixi renderer remains isolated for the retirement task.
5. Update canonical docs for the current state, run targeted tests plus full validation and browser smoke, then finalize, commit, and push only the task files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the live Bevy scene renderer adapter for Local Quick Play, online host rooms, and online guest rooms. The adapter keeps the existing GameRenderFrame/camera/smoke contract while feeding authoritative arena, combat snapshots, events, player labels, and current-browser camera data into the Bevy presentation canvas.

Removed the player-facing Bevy proof query branch from the local game shell. PixiJS renderer code remains for TASK-106.6, but the active local/online runtime shells now mount the Bevy scene renderer directly.

Fixed guest-side forwarded simulation events to include the required canonical `seq` field when converting host render events back into SimulationEvent objects.

Validation passed: `bun run typecheck`; `bun run lint`; `bun run format:check`; `bun run test`; `bun run validate:multi-client -- --url http://127.0.0.1:8787 --timeout 60000`. In-app browser smoke loaded `/game`, selected a local fighter, entered the arena, and observed one visible `canvas[data-bevy-presentation-proof="true"]` sized 523x845 with the page fitting the 863px viewport.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Local Quick Play, online host rooms, and online guest rooms now mount the Bevy presentation canvas through a new live `BevyGameSceneRenderer` adapter. The adapter preserves the existing render-frame contract for camera/input/smoke tooling while forwarding authoritative arena objects, combat snapshots, events, labels, and current-browser camera framing into the Bevy presentation layer.

The local proof-query branch was removed from the player-facing game shell, docs now describe Bevy presentation as the active game route path, and tests cover the Bevy adapter, runtime imports, guest event `seq` forwarding, same-computer camera framing, and presentation boundary rules.

Validation passed: `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run test`, `bun run validate:multi-client -- --url http://127.0.0.1:8787 --timeout 60000`, plus an in-app browser smoke on `/game` that entered a local run and mounted one visible Bevy presentation canvas.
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
