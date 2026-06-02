---
id: TASK-106.5
title: Wire local and online rooms to the Bevy presentation path
status: To Do
assignee: []
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:01'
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
  - app/components/game/runtime/
  - app/game/multiplayer/
  - app/game/bevy-core/
  - game-bevy/
  - tests/
  - scripts/multi-client-smoke.mjs
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
  - docs/gameplay.md
  - docs/protocol.md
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
- [ ] #1 Local Quick Play mounts the Bevy-rendered presentation path and preserves local same-computer player input, start-run, restart, pause/leave, camera framing, HUD, and cleanup behavior.
- [ ] #2 Online host rooms mount the Bevy-rendered presentation path while keeping host-owned Bevy gameplay, binary Lightyear state traffic, same-computer local fighters, invited fighters, and lobby handoff intact.
- [ ] #3 Online guest rooms mount the Bevy-rendered presentation path while preserving guest input selection, prediction/interpolation expectations, guest-local camera ownership, restart back to lobby, and leave behavior.
- [ ] #4 Camera framing follows only fighters controlled from the current browser/computer, not remote invited fighters controlled elsewhere.
- [ ] #5 Multi-client smoke or equivalent browser validation proves host and guest can start, move, shoot/place buildables, restart, and return to lobby through the Bevy presentation path.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
