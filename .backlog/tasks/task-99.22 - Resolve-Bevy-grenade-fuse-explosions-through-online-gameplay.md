---
id: TASK-99.22
title: Resolve Bevy grenade fuse explosions through online gameplay
status: Done
assignee:
  - Codex
created_date: '2026-05-31 18:21'
updated_date: '2026-05-31 18:27'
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
  - tests/game-simulation-wasm.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/gameplay.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-game-simulation.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - tests/game-bevy-adapter.test.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - tests/game-bevy-wasm.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 89000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The Bevy Lightyear gameplay path can create grenade projectiles, but they still travel through the generic projectile collision path instead of behaving like fuse-driven explosives. Make grenade projectile motion and expiry authoritative in Bevy so online rooms publish the same combat-relevant outcome and event surface expected by the renderer-facing simulation contract.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Grenade projectiles in Bevy bounce instead of detonating or disappearing when they collide with walls or active zombies before the fuse expires.
- [x] #2 A Bevy grenade explodes when its lifetime expires, removes the projectile, damages active zombies inside its blast radius, applies explosion knockback, and records affected entity ids.
- [x] #3 Bevy gameplay events include explosion events with position, radius, damage, knockback impulse, and affected entity ids, and the TypeScript Bevy adapter returns those events from step results for host publishing.
- [x] #4 Bevy Lightyear snapshots continue to carry grenade projectile state before expiry and host sessions can publish explosion events through the existing control event path.
- [x] #5 Canonical docs describe grenade bounce/explosion support in the Bevy Lightyear slice and keep any still-incomplete grenade/breakable behavior explicit.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a Bevy gameplay event resource and snapshot event shape for explosion events emitted during the current tick.
2. Split Bevy projectile handling so grenades bounce on wall/zombie contact, remain in snapshots before fuse expiry, and explode only when lifetime expires.
3. On grenade explosion, remove the projectile, damage active zombies inside blast radius, apply explosion knockback, update score/wave defeat state through the existing zombie damage path, and record affected ids.
4. Extend the WASM/TypeScript Bevy snapshot types and adapter so Bevy explosion events become SimulationEvent values returned from step results and stored for host publishing.
5. Add Rust, WASM, adapter, and Bevy Lightyear tests for grenade bounce, fuse explosion, and host event publication; update docs and run validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented Bevy grenade fuse behavior as a focused gameplay parity slice. Grenades now bounce on wall/zombie contact before fuse expiry, explode at lifetime expiry, damage and knock back active zombies in radius, and emit explosion events that the TypeScript Bevy adapter returns in SimulationStepResult for host event publication.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented grenade fuse explosion behavior for the Bevy Lightyear gameplay path. Bevy now keeps grenade projectiles alive through pre-fuse collisions by bouncing them, explodes grenades on lifetime expiry, damages and knocks back active zombies in the blast radius, records affected ids, and exposes explosion events through gameplay snapshots. The TypeScript Bevy adapter maps those Bevy events into SimulationEvent values so existing host sessions can publish them over the control event path, and Lightyear transport tests verify grenade projectile snapshots plus explosion events. Updated docs to mark grenade bounce/explosion support and keep remaining gaps explicit. Validation passed: bun run build:game-bevy, bun run check:game-bevy, bun run test:game-bevy, bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts tests/game-bevy-lightyear-transport.test.ts, bun run lint, bun run typecheck, bun run test, bun run format:check.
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
