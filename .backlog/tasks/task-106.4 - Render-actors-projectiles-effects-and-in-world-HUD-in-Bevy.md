---
id: TASK-106.4
title: 'Render actors, projectiles, effects, and in-world HUD in Bevy'
status: Done
assignee:
  - Codex
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:44'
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
  - docs/bevy-lightyear-runtime.md
  - docs/stack.md
modified_files:
  - game-bevy/
  - app/game/bevy-core/
  - tests/bevy-presentation-proof.test.ts
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
  - docs/stack.md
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
- [x] #1 Players P1-P16, host/guest aliases, zombies, brutes, and runners render with the existing directional sprite frames and authoritative facing/aim/target cues in the Bevy-rendered path.
- [x] #2 Projectiles, pickups, muzzle flashes, hit sparks, explosion cores/rings, revive pulses, local/remote markers, player nameplates, health, ammo, and weapon indicators render from authoritative snapshots/events without PixiJS display objects.
- [x] #3 Renderer-only effects remain bounded, pooled or short-lived, and never become gameplay entities or network state.
- [x] #4 In-world HUD information remains above actors and preserves the current player mental model for health, weapon readiness, ammo/uses, local markers, and down/revive status.
- [x] #5 Focused tests or smoke evidence cover asset coverage, direction selection, effect triggering, and non-mutating presentation behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the `BevyPresentationProof` WASM frame contract with presentation-only combat state: players, enemies, projectiles, pickups, local player ids, player labels, and gameplay events. Rust/Bevy will derive actor direction, sprite asset ids, projectile/pickup asset ids, bounded event effects, and in-world HUD sprites from that authoritative input.
2. Keep gameplay authority untouched: the new combat presentation resource lives only in the presentation proof app, does not write to `BevyGameplaySimulation`, and tests will verify consuming snapshots/events does not mutate gameplay snapshots or create gameplay/network entities.
3. Update the TypeScript wrapper with a `setCombatSnapshot(snapshot, options)` helper that serializes `SimulationSnapshot` plus events/local ids/labels into the WASM presentation shape. Keep the API separate from live room rendering so `TASK-106.5` can wire it into Local Quick Play and online rooms.
4. Update the canvas harness to load the committed actor, projectile, pickup, effect, and UI PNG assets emitted by the Bevy frame; draw world sprites, progress markers, and simple nameplate text in depth order.
5. Add focused tests for P1-P16 and host/guest directional assets, enemy direction from target cues, projectile/pickup assets, bounded effects from events, HUD markers/nameplates/health/ammo/weapon/down/revive state, and non-mutating presentation behavior. Update `docs/visual-language.md`, `docs/gameplay.md`, `docs/simulation.md`, and `docs/bevy-lightyear-runtime.md`, then run targeted and full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the Bevy presentation proof combat layer: Rust/WASM now accepts presentation-only combat snapshots and emits directional actors, projectiles, pickups, bounded gameplay-event effects, and in-world HUD sprites. The TypeScript bridge serializes authoritative SimulationSnapshot data/events into that shape, and the canvas proof renderer draws combat sprites, progress bars, and nameplate labels in depth order without mutating gameplay state.

Validation passed: bun run build:game-bevy; bun run check:game-bevy; bun run typecheck; bun run lint; bunx vitest run tests/bevy-presentation-proof.test.ts; bunx vitest run tests/game-runtime.test.ts --testNamePattern "game route runtime mount"; bun run test; bun run format:check. Browser smoke on /game?bevyRendererProof=1 mounted one Bevy proof canvas (523x845), screenshot mean 0.170753, and reported no browser warnings/errors.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Rendered the combat presentation slice in the Bevy proof path. Bevy WASM now consumes presentation-only snapshots/events and emits players, host/guest aliases, enemies, projectiles, pickups, bounded effects, and in-world HUD metadata; the TypeScript wrapper and canvas harness pass and draw that layer. Canonical docs now describe the Bevy combat presentation layer and no-debris visual feedback model. Focused tests and browser smoke cover asset coverage, direction selection, effect bounds, HUD state, and non-mutating behavior.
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
