---
id: TASK-99.7
title: Pump WebRTC DataChannel bytes through Bevy raw links
status: Done
assignee:
  - Codex
created_date: '2026-05-31 15:54'
updated_date: '2026-05-31 15:57'
labels:
  - architecture
  - runtime
  - multiplayer
dependencies: []
references:
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - app/game/multiplayer/session.ts
  - docs/protocol.md
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - app/game/bevy-core/bevy-lightyear-transport.ts
  - app/game/bevy-core/index.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 74000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Connect the existing browser transport shape to the Bevy/Lightyear raw-link bridge without replacing the current JSON multiplayer protocol yet. The Bevy side already exposes raw links that accept inbound bytes and drain outbound bytes. This task adds the browser-side pump that can move binary DataChannel payloads into and out of those raw links, giving the migration a tested transport adapter for later Lightyear replication work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A browser-side transport helper can bind a Bevy raw link id to a DataChannel-like object that accepts binary payloads.
- [x] #2 Inbound ArrayBuffer, ArrayBufferView, and Blob DataChannel messages are converted to bytes and pushed into the matching Bevy raw link.
- [x] #3 Outbound packets drained from the Bevy raw link are sent over the bound DataChannel as binary payloads only while the channel is open.
- [x] #4 The helper detaches event listeners cleanly and rejects non-binary messages without mutating the raw link.
- [x] #5 Focused tests prove both client-style and server-peer-style raw links can move byte payloads through fake DataChannels without changing the current JSON multiplayer sessions.
- [x] #6 Documentation records that this is the raw Lightyear transport adapter path and that production gameplay still uses the current JSON session protocol until the explicit switch.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added `createBevyLightyearDataChannelBridge`, a browser-side adapter that binds a Bevy raw link id to a DataChannel-like object. The bridge converts inbound `ArrayBuffer`, `ArrayBufferView`, and `Blob` messages into bytes and pushes them into the matching raw link, drains outbound raw link packets to `Uint8Array` DataChannel sends only while the channel is open, ignores non-binary messages without mutating the link, and detaches message listeners on dispose. Extended raw-link Vitest coverage for both raw client links and raw server peer links using fake binary DataChannels. Updated runtime and protocol docs to record the binary raw-link DataChannel adapter path while keeping the current JSON room session as production behavior until the explicit switch.

Validation passed: `bunx vitest run tests/game-bevy-lightyear-transport.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added the browser-side binary DataChannel pump for the Bevy/Lightyear raw-link bridge. Raw Lightyear link ids can now receive inbound DataChannel bytes, drain outbound packets back to DataChannels, reject non-binary messages without state changes, and detach cleanly; tests cover both client and server-peer link shapes. Docs now distinguish this raw-link transport adapter from the still-current JSON room session protocol.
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
