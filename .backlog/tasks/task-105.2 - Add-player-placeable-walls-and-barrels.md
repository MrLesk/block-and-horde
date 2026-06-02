---
id: TASK-105.2
title: Add player-placeable walls and barrels
status: Done
assignee:
  - Codex
created_date: '2026-06-02 18:09'
updated_date: '2026-06-02 18:35'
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
  - app/components/game/runtime/online-guest-prediction.ts
  - app/game/simulation/types.ts
  - app/game/runtime/types.ts
  - app/game/hud/touch-controls-state.ts
  - app/game/multiplayer/protocol.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/rendering/render-frame.ts
  - game-bevy/src/lib.rs
  - tests/helpers/simulation-fixtures.ts
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-wasm.test.ts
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
- [x] #1 Players can select wall or barrel placement through the weapon-like input/HUD flow without replacing existing weapon behavior accidentally.
- [x] #2 The Bevy authority validates placement position, cooldown/resource rules, collision clearance, arena bounds, and blocked-object constraints before registering a buildable arena object.
- [x] #3 Placed walls block movement/projectiles according to wall rules; placed barrels use existing barrel health, collision, and explosion rules.
- [x] #4 Local and online rooms send placement intent through the same input/authority path and render placed objects from host-authored snapshots.
- [x] #5 Docs and tests cover successful placement, rejected placement, multiplayer input propagation, and restart/reset behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by current user choices:
1. Treat `wall` and `barrel` as finite-use weapon-like slots in the existing weapon cycle. The existing `switchWeapon` and `firing` input path carries selection and placement intent; no separate build-mode input is added.
2. Extend Bevy `PlayerWeapons`, snapshots, weapon switching, cooldowns, finite ammo/use counts, and WASM/TypeScript weapon types with wall and barrel slots.
3. When the selected slot is `wall` or `barrel`, pressing fire asks Bevy to place an arena object in front of the player along the aim direction. Bevy validates uses, cooldown, arena bounds, player/enemy/arena-object clearance, and then registers a solid wall or explosive barrel with deterministic ids.
4. Keep placed walls using existing wall collision/projectile rules and placed barrels using existing barrel health/explosion rules.
5. Update renderer/HUD/touch weapon labels, protocol types, docs, and focused tests for successful placement, rejected blocked placement, finite-use consumption, and restart/reset behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the approved build-slots model: wall and barrel are finite-use weapon-like slots selected through existing weapon switching and placed by firing. The Bevy authority validates uses, cooldown, arena bounds, intact arena-object clearance, alive player clearance, and active/spawning enemy clearance before registering a solid wall or explosive barrel arena object. Guest prediction now predicts selection only for buildables; placement remains host-authored because occupancy validation is authoritative.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented player-placeable walls and barrels as finite-use weapon-like slots. Bevy player inventories and snapshots now include wall and barrel state, weapon switching can select them, and firing with those slots validates placement before spawning solid wall or explosive barrel arena objects with deterministic ids. Placed walls use existing wall collision/projectile-blocking behavior, while placed barrels use existing barrel health and explosion behavior.

Updated TypeScript weapon types, multiplayer protocol types, Bevy adapter mappings, generated WASM bridge output, HUD/touch labels, renderer weapon indicators/ammo ratios, and guest presentation prediction so local and online rooms carry the same input/authority path. Updated canonical gameplay, simulation, protocol, and Bevy-Lightyear runtime docs to describe buildable slots and host-owned placement validation.

Validation passed: `cargo fmt --manifest-path game-bevy/Cargo.toml`; `bun run check:game-bevy`; `bun run test:game-bevy`; `bun run build:game-bevy`; `bunx vitest run tests/game-bevy-adapter.test.ts tests/game-bevy-wasm.test.ts tests/game-runtime.test.ts tests/game-hud.test.ts tests/game-rendering.test.ts`; `bun run typecheck`; `bun run lint`; `bun run test`; `bun run format:check`; `git diff --check`.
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
