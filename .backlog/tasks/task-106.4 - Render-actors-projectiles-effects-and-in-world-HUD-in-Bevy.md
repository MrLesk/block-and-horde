---
id: TASK-106.4
title: 'Render actors, projectiles, effects, and in-world HUD in Bevy'
status: To Do
assignee: []
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:01'
labels:
  - bevy
  - renderer
  - assets
  - hud
dependencies:
  - TASK-106.3
documentation:
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
modified_files:
  - game-bevy/
  - app/game/assets/
  - app/game/bevy-core/
  - app/game/rendering/
  - tests/
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
parent_task_id: TASK-106
priority: high
ordinal: 126000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the active combat presentation from PixiJS entity mappings into the Bevy-rendered path. Bevy should render players, invited fighters, zombies, brutes, runners, projectiles, pickups, weapon indicators, transient combat effects, and in-world player state using the existing committed asset family and the same authoritative gameplay snapshots/events. Presentation must stay separate from gameplay authority even though both run in Bevy: visual-only systems cannot change collision, damage, input, pickups, waves, score, or multiplayer state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Players P1-P16, host/guest aliases, zombies, brutes, and runners render with the existing directional sprite frames and authoritative facing/aim/target cues in the Bevy-rendered path.
- [ ] #2 Projectiles, pickups, muzzle flashes, hit sparks, explosion cores/rings, revive pulses, local/remote markers, player nameplates, health, ammo, and weapon indicators render from authoritative snapshots/events without PixiJS display objects.
- [ ] #3 Renderer-only effects remain bounded, pooled or short-lived, and never become gameplay entities or network state.
- [ ] #4 In-world HUD information remains above actors and preserves the current player mental model for health, weapon readiness, ammo/uses, local markers, and down/revive status.
- [ ] #5 Focused tests or smoke evidence cover asset coverage, direction selection, effect triggering, and non-mutating presentation behavior.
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
