---
id: TASK-99.5
title: Expose Lightyear raw links to the browser bridge
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:34'
updated_date: '2026-05-31 15:48'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/multiplayer/session.ts
  - >-
    /Users/alex/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/lightyear_raw_connection-0.26.4/src/lib.rs
  - >-
    /Users/alex/.cargo/registry/src/index.crates.io-1949cf8c6b5b557f/lightyear_link-0.26.4/src/lib.rs
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - game-bevy/Cargo.toml
  - game-bevy/Cargo.lock
  - game-bevy/src/lib.rs
  - app/game/bevy-core/generated/block_and_horde_bevy.d.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm.d.ts
  - app/game/bevy-core/index.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-99
priority: high
ordinal: 72000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the browser-facing transport seam needed to connect WebRTC DataChannels to Lightyear. The Bevy WASM runtime should be able to create Lightyear raw client/server link entities, accept inbound byte packets from JavaScript, and expose outbound byte packets for JavaScript to send over the existing WebRTC DataChannels. This does not replace production room networking yet; it establishes the tested bridge that a later room integration can use.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Bevy WASM runtime can create Lightyear raw client links and raw server peer links with stable browser-provided identifiers.
- [x] #2 Browser code can push inbound byte packets into a Lightyear link and drain outbound byte packets from that link through the generated WASM bridge.
- [x] #3 The bridge exposes enough link status for tests to verify raw links become connected through Lightyear's raw connection plugin and that packet buffers move in the expected direction.
- [x] #4 TypeScript wrapper APIs provide typed methods for creating raw links, pushing inbound packets, queueing outbound packets for bridge tests, draining outbound packets, and reading link status.
- [x] #5 Focused Rust and Vitest tests prove the raw link bridge compiles, connects, and preserves packet byte payloads without switching production multiplayer yet.
- [x] #6 Documentation records that the selected migration path is to feed the existing WebRTC DataChannels into Lightyear raw links.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `game-bevy/src/lib.rs` with a small browser raw-link registry: stable link ids map to Lightyear `Link` entities, synthetic raw socket addresses, and raw client/server link components.
2. Expose wasm-bindgen methods on `BevyGameplaySimulation` to create raw client links, create raw server links plus server peer links, push inbound packets, queue outbound packets for tests, drain outbound packets, and read link status.
3. Add Rust tests proving Lightyear raw connection observers mark client and server peer links connected and that byte payloads survive inbound/outbound buffer movement.
4. Regenerate `app/game/bevy-core/generated` and update `app/game/bevy-core/wasm-bevy-gameplay.ts` with typed wrapper APIs and packet/status types.
5. Add focused Vitest coverage that drives the generated browser bridge through the wrapper, verifies raw link status, and round-trips byte payloads.
6. Update `docs/bevy-lightyear-runtime.md` to state the selected migration path: existing WebRTC DataChannels feed Lightyear raw links; production room networking remains unchanged until the room integration switch.
7. Run `bun run build:game-bevy`, focused tests, lint, typecheck, full tests, and format checks before finalizing and committing only this task's files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the browser raw-link bridge for the Bevy WASM runtime. The bridge can create raw client links, raw server links, and raw server peer links using browser-provided ids; push inbound byte payloads into Lightyear `Link` buffers; drain outbound payloads for JavaScript to send over DataChannels; and expose link status snapshots. Native Rust tests prove the same raw link entity shapes connect through Lightyear's raw connection plugin, while Vitest coverage drives the generated WASM bridge through the TypeScript wrapper and verifies packet buffer movement. `docs/bevy-lightyear-runtime.md` now records the selected migration path: existing WebRTC DataChannels feed Lightyear raw links, with production room networking unchanged until the later integration switch.

Validation passed: `bun run build:game-bevy`, `bunx vitest run tests/game-bevy-wasm.test.ts tests/game-bevy-lightyear-transport.test.ts tests/game-bevy-adapter.test.ts`, `cargo test --manifest-path game-bevy/Cargo.toml`, `bun run check:game-bevy`, `bun run typecheck`, `bun run lint`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Exposed Lightyear raw-link entities through the Bevy WASM bridge and TypeScript wrapper so browser code can create raw client/server links, move inbound and outbound byte packets, and inspect link status by stable id. Added Rust coverage for Lightyear raw connection behavior and Vitest coverage for the generated browser bridge, and documented the selected migration path of feeding existing WebRTC DataChannels into Lightyear raw links while leaving production room networking unchanged for now.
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
