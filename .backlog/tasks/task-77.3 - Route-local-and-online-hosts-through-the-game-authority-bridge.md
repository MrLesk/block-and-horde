---
id: TASK-77.3
title: Route local and online hosts through the game authority bridge
status: Done
assignee:
  - '@codex'
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:46'
labels:
  - runtime
  - multiplayer
  - wasm
dependencies:
  - TASK-77.2
documentation:
  - docs/protocol.md
  - docs/simulation.md
modified_files:
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/game/authority/types.ts
  - app/game/authority/wasm-game-authority.ts
  - app/game/core/generated/block_and_horde_core.d.ts
  - app/game/core/generated/block_and_horde_core.js
  - app/game/core/generated/block_and_horde_core_bg.wasm
  - app/game/core/generated/block_and_horde_core_bg.wasm.d.ts
  - app/game/multiplayer/room.ts
  - app/game/multiplayer/session.ts
  - game-core/src/lib.rs
  - tests/game-runtime.test.ts
parent_task_id: TASK-77
priority: high
ordinal: 46000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update local offline play and online host play so the UI sends input commands into the same authority boundary and renders snapshots/events returned by that boundary. The local browser authority and host-browser multiplayer authority should look like the same server-facing contract to the TypeScript UI and networking layers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The standalone local game flow drives gameplay only through the authority bridge contract.
- [x] #2 Online host gameplay drives the same authority bridge contract and publishes the returned snapshots/events to guests.
- [x] #3 Guest clients continue to send input and render host-authored snapshots without gaining gameplay authority.
- [x] #4 Pause, resume, end, restart, health diagnostics, HUD, audio cues, and rendering read from the bridge snapshots/events.
- [x] #5 Tests cover local offline play and host/guest multiplayer flows through the shared boundary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Introduce a TypeScript-side authority adapter surface that matches the existing runtime/session needs while routing authoritative calls through the Rust/WASM bridge.
2. Extend the Rust/WASM authority only where routing requires it: peer/render diagnostics, player registration/removal, and snapshot/event fields consumed by HUD, renderer, audio, and multiplayer publication.
3. Update the standalone local game shell to create the WASM authority, queue local inputs through the shared boundary, and render returned snapshots/events.
4. Update the online host room/session path to create and pass the same authority type to host peer sessions, while keeping guests as input/snapshot clients.
5. Update tests that assert implementation details so they assert the shared authority boundary instead, then run the full validation suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Routed standalone local play and online host room/session creation through the Rust/WASM game authority bridge. Extended the bridge contract with player registration/removal and diagnostics needed by existing HUD, audio, render, and multiplayer publishing paths. Guest behavior remains input outbound and snapshot/event inbound only. Validation passed: bun run build:game-core; cargo test --manifest-path game-core/Cargo.toml; bun run lint; bun run typecheck; bun run test; git diff --check; bun run validate:cloudflare; bun run smoke:worker. A prior smoke run failed only while validate:cloudflare was building concurrently and reran cleanly standalone.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Routed both standalone local play and online host play through the shared Rust/WASM game authority boundary. The Vue runtime shell now creates a WASM authority for local matches, and multiplayer host rooms/sessions accept the same authority contract while guests remain snapshot/input clients. The Rust core gained the small runtime-facing surface needed by existing UI/network consumers: player registration/removal, render/peer/outbound snapshot diagnostics, entity removal, and inspection maps compatible with current render/HUD readers.

Verification: bun run build:game-core; cargo test --manifest-path game-core/Cargo.toml; bun run lint; bun run typecheck; bun run test; git diff --check; bun run validate:cloudflare; bun run smoke:worker.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
