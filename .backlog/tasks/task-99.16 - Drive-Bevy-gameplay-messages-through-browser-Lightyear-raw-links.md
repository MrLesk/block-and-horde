---
id: TASK-99.16
title: Drive Bevy gameplay messages through browser Lightyear raw links
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-31 17:31'
updated_date: '2026-05-31 17:39'
labels:
  - runtime
  - bevy
  - multiplayer
dependencies: []
references:
  - app/game/bevy-core/bevy-lightyear-transport.ts
  - app/game/bevy-core/wasm-bevy-gameplay.ts
  - game-bevy/src/lib.rs
  - tests/game-bevy-lightyear-transport.test.ts
documentation:
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - app/game/bevy-core/bevy-lightyear-gameplay-session.ts
  - app/game/bevy-core/index.ts
  - tests/game-bevy-lightyear-transport.test.ts
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
parent_task_id: TASK-99
priority: high
ordinal: 83000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Move the Bevy and Lightyear migration beyond raw packet plumbing by adding a browser-side gameplay session boundary that sends typed guest player input through Lightyear raw links and delivers host-authored Bevy gameplay snapshots back to the guest through the same DataChannel-compatible bridge. This is the browser-facing transport seam needed before production room sessions can switch away from JSON gameplay messages.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A browser-side Bevy Lightyear gameplay session can create one host peer link and one guest client link over DataChannel-compatible transports.
- [x] #2 Guest input queued through the browser-side session reaches the host Bevy gameplay world through Lightyear and advances the existing guest-controlled player.
- [x] #3 Host Bevy snapshots published through Lightyear reach the guest browser-side session and can be drained as typed Bevy gameplay snapshots.
- [x] #4 The bridge preserves host authority: guests only send input, and received guest snapshots come from the host-authored Bevy world.
- [x] #5 Focused tests cover the full browser-side path from guest input to host movement to guest snapshot receipt using fake linked DataChannels.
- [x] #6 Canonical runtime docs describe the browser-side Bevy Lightyear gameplay session boundary while keeping production JSON room sessions marked as current until the explicit switch.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a small browser-facing Bevy Lightyear gameplay session module under `app/game/bevy-core` that composes the existing `WasmBevyGameplay` raw-link methods and `createBevyLightyearDataChannelBridge` instead of introducing a separate transport stack.
2. Expose host-peer and guest-client helpers that bind one server peer link and one client link to DataChannel-compatible transports, with explicit methods for guest input, host stepping, packet flushing, and guest snapshot draining.
3. Extend `tests/game-bevy-lightyear-transport.test.ts` with a fake linked binary DataChannel path that proves guest input moves the host-owned Bevy player and the resulting host snapshot arrives on the guest through Lightyear.
4. Update `docs/bevy-lightyear-runtime.md` and `docs/protocol.md` to state that the browser-side Bevy Lightyear gameplay session boundary exists, while production room sessions still use JSON until the switch is made.
5. Run focused Bevy Lightyear transport tests, then full validation: lint, typecheck, test, and format check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Vitest runs the browser-targeted Lightyear Wasm slice under Node, where Lightyear's web keepalive plugin expects `Worker`. The focused browser session test installs a test-only Worker shim so the real Wasm/Lightyear path can be stepped under Vitest without changing production browser behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added a browser-side Bevy Lightyear gameplay session boundary that composes the existing Wasm Bevy raw-link methods with the DataChannel raw-link bridge. The host peer session owns server/peer raw links and can step and flush host-authored snapshots; the guest session owns the client raw link and can queue typed `PlayerInput`, flush outbound packets, and drain typed host `GameplaySnapshot` messages. Focused coverage now drives input from a fake guest DataChannel into the host Bevy world, verifies the host-owned player moves and applies the input sequence, then verifies the host-authored snapshot reaches the guest through Lightyear. Runtime and protocol docs now describe this browser session boundary while keeping the production JSON room session as current until the explicit switch. Validation passed: focused Bevy Lightyear transport test, lint, typecheck, full test suite, and format check.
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
