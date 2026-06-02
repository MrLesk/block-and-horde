---
id: TASK-104
title: Optimize hosted rooms for 100 active guests
status: Done
assignee:
  - Codex
created_date: '2026-06-02 16:25'
updated_date: '2026-06-02 16:33'
labels:
  - multiplayer
  - performance
  - webrtc
  - bevy
dependencies: []
references:
  - 'https://www.ietf.org/rfc/rfc8831.html'
  - >-
    https://developer.mozilla.org/en-US/docs/Games/Techniques/WebRTC_data_channels
  - 'https://webrtcforthecurious.com/docs/07-data-communication/'
  - >-
    https://cbournhonesque.github.io/lightyear/book/concepts/replication/replicate.html
  - >-
    https://cbournhonesque.github.io/lightyear/book/concepts/advanced_replication/interest_management.html
documentation:
  - docs/protocol.md
  - docs/bevy-lightyear-runtime.md
  - docs/simulation.md
  - docs/setup.md
  - DEVELOPMENT.md
modified_files:
  - tests/game-multiplayer-room.test.ts
  - app/game/simulation/types.ts
  - DEVELOPMENT.md
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
  - docs/simulation.md
priority: high
ordinal: 116000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve the browser-hosted online room path so the room-scale harness can sustain 100 active invited fighters from one host browser. Baseline before this task: `BLOCK_AND_HORDE_ROOM_SCALE_GUESTS=100 bun run validate:room-scale` connected all fighters and applied input, but failed the 100 ms host-step ceiling because the fake test DataChannel synchronously executed guest receive work inside the host send call. Keep the host browser authoritative and Cloudflare limited to website/signaling; do not move gameplay authority to Workers.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The 100-guest room-scale harness passes locally with `BLOCK_AND_HORDE_ROOM_SCALE_GUESTS=100 bun run validate:room-scale` under the existing 100 ms max host-step ceiling.
- [x] #2 The optimization preserves binary Bevy Lightyear gameplay traffic on `bh-state-v1`; no JSON gameplay snapshot fallback is introduced.
- [x] #3 Guest input for every active invited fighter is still applied by the host during the scale harness.
- [x] #4 Every connected guest receives at least one host-authored gameplay snapshot during the scale harness.
- [x] #5 Docs capture the validated 100-guest result, or clearly record the remaining bottleneck if the goal cannot be reached in this task.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Research notes: WebRTC DataChannels are SCTP over DTLS over ICE/UDP, and unordered `maxRetransmits: 0` gives UDP-like delivery but still uses browser-managed DataChannel semantics and congestion behavior. Lightyear documentation points at interest management/replication targeting for larger client counts, but local profiling showed the current 100-guest harness bottleneck was not Bevy simulation or host packet generation. Temporary timing showed Bevy step around 2 ms after warmup while synchronous fake DataChannel send made host publish pay guest-side snapshot receive/WASM processing, reaching >200 ms host steps. Making fake DataChannel delivery asynchronous changed the 100-fighter room-scale result to 9.75 ms max / 4.03 ms average in the captured verbose run, matching browser `RTCDataChannel.send()` call-stack behavior more closely.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Changed the room test fake DataChannel to deliver peer messages asynchronously, so host-step timing does not include guest-side receive processing that real browser `RTCDataChannel.send()` would not run synchronously.
- Updated tests that relied on synchronous fake delivery to wait for queued fake DataChannel messages.
- Promoted the room-scale harness and remote-peer diagnostic budget to 100 online fighters.
- Updated setup, development, simulation, and Bevy Lightyear runtime docs to describe the 100-fighter validation target and its fake-network boundary.

Validation:
- `bun run validate:room-scale`
- `BLOCK_AND_HORDE_ROOM_SCALE_GUESTS=100 bunx vitest run tests/game-multiplayer-room.test.ts --testNamePattern "scales Bevy Lightyear room transport under online fighter load" --reporter=verbose` reported `100 fighters, 20 ticks, max host step 9.75 ms, avg 4.03 ms`
- `bunx vitest run tests/game-multiplayer-room.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run format:check`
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
