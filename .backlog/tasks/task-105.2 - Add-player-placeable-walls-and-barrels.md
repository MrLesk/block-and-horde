---
id: TASK-105.2
title: Add player-placeable walls and barrels
status: To Do
assignee: []
created_date: '2026-06-02 18:09'
labels:
  - gameplay
  - bevy
  - input
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - docs/gameplay.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
  - app/game/simulation/types.ts
  - app/game/runtime/keyboard-input.ts
  - app/game/runtime/pointer-input.ts
  - app/game/hud/hud-state.ts
  - app/components/game/hud/GameHudOverlay.vue
  - app/game/multiplayer/protocol.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - game-bevy/src/lib.rs
  - tests/game-bevy-adapter.test.ts
  - tests/game-multiplayer-protocol.test.ts
  - tests/game-runtime.test.ts
  - tests/game-hud.test.ts
parent_task_id: TASK-105
priority: high
ordinal: 119000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add buildable defenses as a weapon-like gameplay flow. Players should be able to select and place solid wall segments and explosive barrels during a run, with placement validated by the Bevy authority and reflected through the existing host snapshot/event path.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Players can select wall or barrel placement through the weapon-like input/HUD flow without replacing existing weapon behavior accidentally.
- [ ] #2 The Bevy authority validates placement position, cooldown/resource rules, collision clearance, arena bounds, and blocked-object constraints before registering a buildable arena object.
- [ ] #3 Placed walls block movement/projectiles according to wall rules; placed barrels use existing barrel health, collision, and explosion rules.
- [ ] #4 Local and online rooms send placement intent through the same input/authority path and render placed objects from host-authored snapshots.
- [ ] #5 Docs and tests cover successful placement, rejected placement, multiplayer input propagation, and restart/reset behavior.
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
