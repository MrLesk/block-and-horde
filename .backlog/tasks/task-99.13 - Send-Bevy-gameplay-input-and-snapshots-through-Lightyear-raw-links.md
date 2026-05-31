---
id: TASK-99.13
title: Send Bevy gameplay input and snapshots through Lightyear raw links
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 16:50'
updated_date: '2026-05-31 17:15'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - app/game/bevy-core/bevy-lightyear-transport.ts
  - tests/game-bevy-lightyear-transport.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - game-bevy/src/lib.rs
  - app/game/bevy-core/generated/block_and_horde_bevy.d.ts
  - app/game/bevy-core/generated/block_and_horde_bevy.js
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm
  - app/game/bevy-core/generated/block_and_horde_bevy_bg.wasm.d.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 80000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the migration beyond raw byte pumping by registering Bevy gameplay input and snapshot messages with Lightyear and proving they travel over the existing WebRTC-compatible raw-link path. A guest-side Bevy client should be able to queue player input into a Lightyear message channel, the host-side Bevy runtime should receive and apply that input during its tick, and the host should publish Bevy snapshots back through a Lightyear snapshot channel for guest-side consumption. Keep this focused under TASK-99: production room sessions may continue using the JSON protocol until the explicit session switch; full prediction/rollback/interpolation, binary room cutover, and complete game-rule parity remain outside this task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Bevy registers dedicated Lightyear channels and message types for gameplay input from guest to host and gameplay snapshots from host to guest.
- [x] #2 Raw client and raw server-peer links created by the Bevy WASM bridge are configured with the required Lightyear channel senders/receivers and message sender/receiver components through the protocol registration path.
- [x] #3 Guest-side Bevy code can queue a player input message onto a raw client link; after pumping raw packets into the host raw peer link, the host Bevy tick applies that input to the authoritative player state.
- [x] #4 Host-side Bevy code publishes authoritative gameplay snapshots through the snapshot channel; after pumping raw packets into the guest raw client link, guest-side Bevy code can drain the received snapshots for rendering/session integration.
- [x] #5 Focused Rust coverage proves typed guest input and host snapshots move through Lightyear raw links; Vitest coverage proves the DataChannel-compatible raw packet bridge uses Lightyear raw links from the WASM bridge.
- [x] #6 Canonical Bevy/Lightyear runtime docs describe that typed gameplay messages now travel over Lightyear raw links, while production room sessions still use JSON until the explicit session switch.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend `game-bevy/src/lib.rs` with Lightyear protocol registration for gameplay input and snapshot channels/messages, deriving deserialize support for the message payloads that cross Lightyear.
2. Configure raw client and raw server-peer links through Lightyear direction registration so channel senders/receivers and message sender/receiver components are present on the correct link entities.
3. Add Bevy systems and WASM bridge methods: guest/client links can queue network player input messages, host/server-peer links drain those messages into `PendingPlayerInputs` before input application, host links publish authoritative snapshots, and guest/client links collect received snapshots for JavaScript to drain.
4. Update the TypeScript WASM wrapper and generated bindings. Cover the typed input/snapshot exchange in Rust, and keep Vitest coverage focused on the browser DataChannel-compatible raw-link bridge because Lightyear WASM app teardown is not stable in Vitest after a full typed exchange.
5. Update `docs/bevy-lightyear-runtime.md` and `docs/protocol.md` to describe typed gameplay messages over Lightyear raw links while keeping the production JSON room session boundary explicit. Run focused Bevy/transport validation, then full lint/typecheck/test/format before finalizing and committing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented typed Lightyear gameplay channels for Bevy raw links. A duplicate full exchange in Vitest was not kept because Lightyear's WASM app teardown panics in Node/Vitest after a full typed message exchange; the typed exchange is covered by the native Rust test, while Vitest keeps browser raw-link/DataChannel bridge coverage.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Registered Bevy gameplay input and snapshot messages with Lightyear and configured browser raw client/server-peer links with the correct channel senders, receivers, and message components. Guest raw links can now queue `PlayerInput`; host raw peer links drain that input into `PendingPlayerInputs` before the Bevy tick applies it; host links publish `GameplaySnapshot`; guest links collect received snapshots by raw link id for future room-session integration.

The TypeScript WASM wrapper now has an explicit Lightyear constructor option plus network input/snapshot drain methods, while the default constructor remains the headless gameplay app used by existing tests. Canonical docs now state that typed Bevy messages travel through the Lightyear raw-link slice and that production room sessions still use JSON until the explicit session switch.

Validation passed: `bun run build:game-bevy`, `cargo test --manifest-path game-bevy/Cargo.toml lightyear_raw_links_send_gameplay_input_and_snapshots -- --nocapture`, `bunx vitest run tests/game-bevy-lightyear-transport.test.ts tests/game-bevy-wasm.test.ts tests/game-bevy-adapter.test.ts`, `bun run check:game-bevy`, `bun run test:game-bevy`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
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
