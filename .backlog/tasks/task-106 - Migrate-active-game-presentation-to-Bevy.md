---
id: TASK-106
title: Migrate active game presentation to Bevy
status: Done
assignee: []
created_date: '2026-06-02 18:59'
updated_date: '2026-06-02 20:07'
labels:
  - bevy
  - renderer
  - architecture
  - gameplay
dependencies: []
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/protocol.md
modified_files:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - app/components/game/runtime/
  - app/game/rendering/
  - app/game/assets/
  - game-bevy/
  - tests/
priority: high
ordinal: 122000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move Block & Horde from the current Bevy-gameplay-plus-PixiJS-presentation model toward a proper browser Bevy game. The current repo state already has Bevy as the authoritative gameplay runtime, Lightyear raw links for browser rooms, generated arena assets, deterministic terrain tiles, no persistent gameplay debris, and player-placeable wall/barrel buildables. The remaining architectural gap is that PixiJS is still the canonical game scene renderer in docs and runtime code. This parent tracks the migration in focused slices so the stack decision, runtime boundary, asset pipeline, entity presentation, HUD/audio, and final Pixi removal are reviewable independently. Cloudflare must remain hosting/signaling only; gameplay authority stays in the host browser.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Canonical docs describe Bevy as the active game scene runtime/presentation path once the migration is complete, with Nuxt limited to website, lobby, shell, signaling, and browser mounting responsibilities.
- [x] #2 The browser game route can render the active arena through Bevy instead of PixiJS while preserving the existing host-authoritative Bevy gameplay and Lightyear room topology.
- [x] #3 The committed raster asset family, terrain tile variants, entrance/door markers, buildable walls, barrels, pickups, projectiles, actors, enemies, effects, and HUD/world markers are usable from the Bevy-rendered path with project-owned attribution intact.
- [x] #4 Local Quick Play and browser-created online rooms use the same Bevy-rendered presentation path, including same-computer players, invited fighters, prediction/interpolation expectations, camera ownership, restart, and lobby handoff.
- [x] #5 PixiJS game-scene runtime dependencies and renderer code are removed or retired after parity is proven, without preserving dual renderer fallbacks.
- [x] #6 Validation covers Bevy rendering smoke, local gameplay, online room gameplay, asset coverage, typecheck, lint, full tests, format/diff checks, and relevant docs.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. TASK-106.1 records the canonical Bevy-rendered stack contract before runtime work begins. This is the architecture decision point: Bevy becomes the target game-scene presentation owner, Nuxt stays shell/lobby/signaling, Cloudflare stays signaling-only, and PixiJS is marked for retirement rather than kept as a player-facing fallback.
2. TASK-106.2 establishes a Bevy browser renderer bootstrap inside the existing Nuxt game shell lifecycle with canvas mount, resize/focus/cleanup, and committed asset loading proof.
3. TASK-106.3 ports the arena tilemap and static/dynamic arena props into the Bevy-rendered path using the generated terrain variants, entrance/door markers, walls, crates, barrels, buildable walls, and placed barrels while keeping terrain presentation-only.
4. TASK-106.4 ports actors, projectiles, pickups, effects, and in-world HUD presentation into Bevy using authoritative snapshots/events and the existing committed asset family.
5. TASK-106.5 wires Local Quick Play and browser-created online rooms to the Bevy presentation path, preserving Lightyear input/state flow, same-computer fighters, invited fighters, camera ownership, restart, and lobby handoff.
6. TASK-106.6 retires PixiJS game-scene runtime code and dependencies after Bevy parity is proven, without leaving a player-facing dual-renderer fallback.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
All tracked Bevy presentation migration subtasks are complete. The active game route uses Bevy presentation for Local Quick Play and browser-created online rooms; PixiJS game-scene runtime code and dependency have been removed; committed assets, buildables, debris removal, camera ownership, runtime wiring, docs, and validation are covered by the completed subtasks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The active game presentation migration to Bevy is complete across the tracked task series. Canonical docs describe Bevy as the game-scene runtime and presentation owner, Local Quick Play and online rooms mount the Bevy presentation path, the committed raster asset family is used by the Bevy-rendered path, same-computer camera ownership is preserved, and PixiJS game-scene runtime code/dependencies have been removed.

Validation was completed across the subtasks, including Bevy rendering smoke, local gameplay browser smoke, online multi-client smoke, asset checks, lint, typecheck, full tests, format/diff checks, and production build validation.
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
