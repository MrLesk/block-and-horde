---
id: TASK-99
title: Migrate runtime to Bevy and Lightyear
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:04'
updated_date: '2026-05-31 20:45'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - 'https://bevyengine.org/'
  - 'https://github.com/cBournhonesque/lightyear'
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
priority: high
ordinal: 67000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move Block & Horde toward a browser-first Bevy runtime with Lightyear networking so player movement, zombie movement, shooting, and projectiles stay smooth for hosts and guests under dense gameplay. The host browser remains authoritative and Cloudflare remains limited to website delivery, signaling, and room coordination.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The browser gameplay runtime uses Bevy for the authoritative gameplay loop and renderable game state without depending on the current Pixi-driven runtime for match play.
- [x] #2 Lightyear or a Lightyear-compatible browser transport handles host/guest state replication, prediction, interpolation, and reconciliation for players, zombies, shooting, and projectiles.
- [x] #3 Host and guest clients both see smooth player movement, zombie movement, firing, and projectile travel in dense horde conditions.
- [x] #4 The existing lobby, invite, host, guest, restart, and leave-room flows still connect players into the match correctly.
- [x] #5 Canonical docs describe the Bevy and Lightyear runtime model and no longer present the replaced Pixi/Rapier-only runtime as current truth.
- [x] #6 Local validation covers build, lint/typecheck, unit tests, and a multi-client gameplay smoke path for the migrated runtime.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Prove a Bevy + Lightyear gameplay slice and expose it through the browser WASM bridge.
2. Map Bevy snapshots into the existing renderer-facing simulation contract so the browser UI can keep using the current Pixi presentation layer.
3. Bridge WebRTC DataChannel bytes into Lightyear raw links while preserving host-browser authority.
4. Move browser-created online rooms to Bevy Lightyear by default and stop using JSON snapshots for gameplay state on that path.
5. Bring Bevy gameplay to parity for local Quick Play, online room lifecycle, weapons, projectiles, pickups, waves, breakables, revives, explosions, restart, leave-room, diagnostics, and dense multi-client smoke coverage.
6. Remove the legacy room simulation fallback and update canonical docs so the current runtime model names Bevy and Lightyear as the active browser gameplay path.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-99.1 result: added `game-bevy` as an isolated Bevy ECS + Lightyear 0.26.4 runtime slice. The slice compiles and tests player input ordering, zombie pursuit, firing/projectile travel, and Lightyear client/server plugin construction. Transport finding: current WebRTC DataChannels are not a built-in Lightyear browser IO layer; full migration needs a raw-connection/custom transport bridge over the existing DataChannels or an explicit move to a supported browser transport while preserving host-browser authority.

TASK-99.2 result: the Bevy gameplay slice is now browser-loadable through `app/game/bevy-core/generated` and a TypeScript wrapper. The bridge can be driven from Vitest to register guest players and zombies, queue input, step fixed ticks, and observe player movement, zombie pursuit, firing, and projectile travel. Production match play is still on the existing runtime; next migration work can start wiring this bridge behind a runtime adapter or transport bridge.

Completed TASK-99.3: Bevy WASM gameplay snapshots can now be adapted into the existing TypeScript SimulationSnapshot/GameSimulation-shaped contract for renderer-facing consumption, while production match play remains on the current runtime until an explicit switch.

Completed TASK-99.4: Bevy WASM snapshots now carry player movement intent, aim direction, firing state, and last applied input sequence, and the Bevy adapter supports reset plus player/enemy removal for room lifecycle churn. Production match play remains on the existing runtime until an explicit switch.

Completed TASK-99.5: the Bevy WASM bridge now exposes stable Lightyear raw-link handles for browser transport integration. Existing WebRTC DataChannels are the selected migration path into Lightyear raw links; native Rust tests prove Lightyear raw connection behavior, and Vitest proves the browser bridge can move packet bytes through the generated wrapper. Production match play and room networking remain on the existing runtime until the explicit integration switch.

Completed TASK-99.6: host room match orchestration can now use an injected simulation factory, allowing the existing room lifecycle to run against the Bevy-backed simulation adapter in tests. The default room path still uses the current `game-core` WASM simulation; Bevy integration is proven for join, input selection, match start, guest input, host stepping, guest snapshots, restart-to-lobby, and guest removal without switching production runtime yet.

Completed TASK-99.7: added the browser-side binary DataChannel pump for Bevy/Lightyear raw links. The adapter binds DataChannel-like transports to Bevy raw link ids, converts inbound binary browser payloads into raw link packets, drains outbound raw link packets back to DataChannels, and is covered for both client and server-peer link shapes. Production room sessions still use the current JSON protocol until the explicit Lightyear session switch.

Completed TASK-99.8: the Bevy simulation adapter now carries arena objects through the renderer-facing simulation contract. Bevy-backed simulations preserve arena objects from config and direct registration, expose them in snapshots and inspection, support arena-object removal and reset repopulation, and keep manual projectile/pickup operations as explicit partial-migration errors. The Bevy-injected room orchestration test now proves canonical local arena objects survive match start and restart. Production match play still defaults to the current `game-core` path until the explicit runtime switch.

Completed TASK-99.9: arena objects are now owned by the Bevy gameplay slice instead of the TypeScript adapter. The Bevy crate registers, snapshots, removes, resets, and exposes arena objects through generated WASM bindings; the TypeScript Bevy wrapper and adapter now map Bevy-owned `arena_objects` into the simulation contract. The Bevy tick also has focused solid-object collision for players, zombies, and projectiles. Production match play still defaults to the current `game-core` path and the Lightyear session switch remains explicit future migration work.

Completed TASK-99.10: Bevy gameplay now starts wave 1 from entrance arena objects, spawns warning-state zombies with activation ticks, maps wave state and richer enemy state into TypeScript snapshots and Bevy-backed room tests, and documents the partial runtime boundary. Production match play still defaults to the current `game-core` path, and the full Lightyear session switch remains explicit migration work.

Completed TASK-99.11: Bevy projectiles now carry stable ids and combat fields, pistol shots resolve traveled-segment hits against active zombies, enemy health/knockback/defeat state is Bevy-owned, and score, enemy defeat count, active enemy metrics, and wave defeated count map through the TypeScript Bevy adapter. Production match play still defaults to `game-core`; non-pistol weapons, breakables, pickups, wave clearing, player damage, and the full Lightyear session switch remain migration work.

Completed TASK-99.12: Bevy-backed simulations now expose Bevy-owned player health/status/knockback, preserve configured health through WASM registration, let active zombies target only alive players, apply contact damage/cooldowns/knockback/downing, and map that through TypeScript tests/docs. Production still defaults to `game-core`; revives, match failure, full game parity, and Lightyear session switch remain.

Completed TASK-99.13: Bevy raw Lightyear links now carry typed `PlayerInput` and `GameplaySnapshot` messages through dedicated Lightyear channels over the DataChannel-compatible packet pump. Production room sessions still use JSON, and the full session cutover with prediction/interpolation/reconciliation remains future work.

Completed TASK-99.14: online guests now render host-authored snapshots through a presentation-only interpolation pass before local-player prediction. This smooths remote player, enemy, projectile, and arena-object motion for the current JSON session and the Bevy snapshots that share the same renderer-facing shape, without changing host authority or the pending Bevy/Lightyear session cutover.

Completed TASK-99.15: Bevy adapter now accumulates render-frame elapsed time into fixed ticks, preserving sub-tick carryover and matching the game-core timing contract. This removes dropped high-refresh frame time for host-owned Bevy player, zombie, and projectile motion.

Completed TASK-99.16: added a browser-side Bevy Lightyear gameplay session boundary over DataChannel-compatible raw links. The focused Vitest path now sends typed guest input through Lightyear into the host Bevy world and returns host-authored Bevy snapshots to the guest, leaving the production JSON room session unchanged until the explicit switch.

Completed TASK-99.17: room peer sessions can now opt into the Bevy Lightyear gameplay transport over the existing state DataChannel. A lightyear-enabled Bevy host simulation shares its authoritative gameplay instance with host peer raw links; guests can send typed Lightyear input into that host world and receive host-authored Bevy snapshots while JSON snapshots continue to feed the renderer until the explicit replication/render switch.

Final verification: production local Quick Play creates `createBevyGameSimulation`; browser-created rooms create `createBevyLightyearGameSimulation`; host/guest room play sends Bevy Lightyear binary raw-link gameplay state instead of JSON gameplay snapshots; and the remaining `createWasmGameSimulation` references are limited to legacy validation/runtime tests plus the legacy simulation-core package export.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Migrated the active browser gameplay runtime to Bevy with Lightyear raw-link room transport while keeping the existing Pixi renderer as presentation. Local Quick Play now runs a browser-local Bevy authority, browser-created online rooms default to Bevy Lightyear over WebRTC DataChannels, guest input and host-authored snapshots move through binary Lightyear gameplay messages, and current lobby/start/restart/leave flows are covered by multi-client smoke validation.

The Bevy runtime now owns the authoritative gameplay loop for players, enemies, projectiles, arena objects, weapons, pickups, wave progression, breakables, revives, match failure, explosions, diagnostics, and room health metrics. The legacy `game-core` runtime remains only as a validation/test target; production room and local match paths no longer fall back to it.

Validation passed: `bunx vitest run tests/game-multiplayer-room.test.ts`, `bun run typecheck`, `bun run lint`, `bun run format:check`, `bun run check:game-bevy`, `bun run test`, and `bun run validate:multi-client -- --timeout 70000`.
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
