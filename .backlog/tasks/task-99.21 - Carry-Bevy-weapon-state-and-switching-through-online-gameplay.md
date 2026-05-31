---
id: TASK-99.21
title: Carry Bevy weapon state and switching through online gameplay
status: Done
assignee:
  - Codex
created_date: '2026-05-31 18:10'
updated_date: '2026-05-31 18:18'
labels:
  - bevy
  - lightyear
  - gameplay
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/multiplayer/session.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/gameplay.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.d.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm.d.ts
  - app/game/multiplayer/session.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - tests/game-bevy-wasm.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 88000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Browser-created online rooms now run through Bevy Lightyear, but the Bevy gameplay slice still exposes every fighter as pistol-only and drops weapon switch input. Carry selected weapon state through the Bevy runtime, WASM bridge, TypeScript simulation adapter, and Lightyear input path so shooting state matches the existing renderer-facing simulation contract.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy player snapshots include the selected weapon and per-weapon availability, ammo, and cooldown state.
- [x] #2 Player input sent through direct Bevy calls and Bevy Lightyear raw links carries weapon switch intent and applies it authoritatively on the next Bevy tick.
- [x] #3 Bevy firing uses the selected weapon for pistol, shotgun, and grenade projectile creation, including ammo consumption and cooldown state.
- [x] #4 The TypeScript Bevy adapter maps Bevy weapon state into SimulationPlayerState instead of hard-coding pistol-only inventory.
- [x] #5 Canonical docs describe the Bevy Lightyear slice as supporting weapon state, switching, and non-pistol projectile creation while keeping still-incomplete gameplay listed explicitly.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Bevy player weapon inventory/current weapon state plus switch intent on PlayerInput, keeping pistol default and enabling shotgun/grenade when a player is registered with those current weapons.
2. Replace pistol-only firing with selected-weapon firing for pistol, shotgun, and grenade projectile creation, including ammo consumption and per-weapon cooldown updates.
3. Extend the wasm-bindgen API and TypeScript Bevy wrapper so direct input and Lightyear raw-link input carry switchWeapon.
4. Map Bevy player weapon snapshots into SimulationPlayerState and align Bevy weapon definitions with canonical gameplay values.
5. Add Rust, WASM bridge, adapter, and Lightyear tests for weapon switching/state/projectiles, update docs, then run full validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy-owned weapon inventory/current weapon state and switch intent across direct WASM calls and Bevy Lightyear raw-link inputs. The Bevy slice now creates pistol, shotgun, and grenade projectiles from selected weapon state, consumes finite shotgun/grenade ammo, and exposes cooldown/ammo state to the renderer-facing adapter.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented Bevy weapon state and switching across the Rust gameplay slice, generated WASM bridge, TypeScript Bevy adapter, and Bevy Lightyear input path. Player snapshots now include selected weapon plus per-weapon ammo/cooldown state; direct and Lightyear inputs carry switchWeapon; firing creates pistol rounds, shotgun pellets, and grenade projectile snapshots from selected weapon state. Updated the Bevy runtime doc to reflect supported weapon state/switching and the remaining gameplay gaps. Validation passed: bun run build:game-bevy, bun run check:game-bevy, bun run test:game-bevy, bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts, bun run lint, bun run typecheck, bun run test, bun run format:check.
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
