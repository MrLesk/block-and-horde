---
id: TASK-77.2
title: Add the Rust/WASM game core package and bridge
status: To Do
assignee: []
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:24'
labels:
  - runtime
  - wasm
  - physics
dependencies:
  - TASK-77.1
documentation:
  - docs/stack.md
  - docs/simulation.md
parent_task_id: TASK-77
priority: high
ordinal: 45000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add the browser-loadable game core package and TypeScript bridge required for the client authority boundary. The game core must expose a stable browser API for creating a match authority, accepting input commands, advancing fixed ticks, and returning serializable snapshots and events. The bridge must be usable by local offline play and host-side online play without involving Cloudflare gameplay services.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The repository contains a Rust/WASM game core package that builds as part of the local toolchain.
- [ ] #2 The game core owns the fixed tick clock and exposes create, start, pause, resume, end, reset, input queue, tick step, snapshot, and event retrieval operations through a browser-safe bridge.
- [ ] #3 The game core includes gameplay-relevant 2D physics in Rust/WASM rather than TypeScript Rapier.
- [ ] #4 TypeScript callers import a narrow bridge interface instead of importing authoritative simulation internals directly.
- [ ] #5 Tests verify the bridge can create a match, apply input, advance ticks, and return snapshots/events in a browser-compatible shape.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
