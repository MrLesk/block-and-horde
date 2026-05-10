---
id: TASK-77
title: Move gameplay authority into a downloadable Rust/WASM game core
status: In Progress
assignee:
  - '@codex'
created_date: '2026-05-10 13:23'
updated_date: '2026-05-10 13:46'
labels:
  - architecture
  - runtime
  - wasm
  - physics
  - multiplayer
dependencies: []
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/gameplay.md
modified_files:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/gameplay.md
  - README.md
priority: high
ordinal: 43000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Canonicalize and implement Block & Horde as a backend-independent browser game. The downloaded client must contain the complete playable game so offline play can run without Cloudflare. Multiplayer still uses a host-browser authoritative match model over the same input/snapshot boundary that a remote server would expose. Rust/WASM owns gameplay simulation and gameplay-relevant 2D physics. TypeScript remains the browser shell for Nuxt/Vue UI, Three.js rendering, input capture, WebRTC plumbing, signaling integration, and presentation-only local effects. Cloudflare remains limited to hosting the website and coordinating signaling.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Canonical docs describe the backend-independent downloadable client architecture and the Rust/WASM gameplay authority boundary.
- [ ] #2 Offline local play runs from the client bundle without requiring Cloudflare signaling or Worker gameplay services.
- [x] #3 The authoritative game core exposes an input-command to snapshot/event contract that local UI and remote peers both use.
- [ ] #4 Gameplay-relevant physics is owned by the Rust/WASM game core; TypeScript physics is limited to presentation-only local effects.
- [x] #5 Existing online host and guest flows use the same authority boundary as offline local play.
- [ ] #6 Validation covers Rust/WASM core tests, TypeScript bridge checks, existing UI/runtime tests, and Cloudflare signaling checks.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. TASK-77.1 updates the canonical docs first so stack, simulation, and protocol boundaries agree on the backend-independent Rust/WASM client authority model.
2. TASK-77.2 adds the Rust/WASM game core package and browser bridge, including gameplay-relevant 2D physics ownership.
3. TASK-77.3 routes local offline play and online host play through the same authority bridge used by guest-facing snapshots/events.
4. TASK-77.4 removes TypeScript authoritative gameplay physics and updates tests/dependencies so TypeScript remains UI, rendering, networking, and presentation-only local effects.

Sequencing: complete TASK-77.1 before code migration. TASK-77.2 provides the bridge for TASK-77.3. TASK-77.4 is final cleanup after runtime callers no longer depend on TypeScript gameplay physics.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-77.1 is complete. Canonical docs now define the backend-independent downloadable client architecture, Rust/WASM authoritative game core, gameplay-relevant 2D physics ownership, TypeScript shell responsibilities, Cloudflare-only hosting/signaling boundary, and shared input-command to snapshot/event authority contract for local offline and online host play. Remaining work starts with TASK-77.2 to add the Rust/WASM game core package and bridge.

TASK-77.2 is complete. The repo now has a Rust/WASM game core package, generated browser WASM artifacts, a typed TypeScript authority bridge, Rapier 2D physics ownership in Rust for the initial bridge path, and validation coverage for creating a match authority, applying input, advancing ticks, and reading snapshots/events. Remaining runtime migration starts with TASK-77.3.

TASK-77.3 is complete. Local offline play and online host play now construct the Rust/WASM authority through the TypeScript bridge and use the same input/snapshot/event boundary as guest-facing multiplayer publication. Remaining work is TASK-77.4 cleanup: remove obsolete TypeScript authoritative physics/simulation code and dependency surface so TypeScript is limited to UI, rendering, networking, and presentation-only local effects.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
