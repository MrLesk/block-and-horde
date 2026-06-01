---
id: TASK-101
title: Validate and improve networked room latency and scale
status: In Progress
assignee:
  - Codex
created_date: '2026-06-01 06:47'
updated_date: '2026-06-01 06:53'
labels:
  - multiplayer
  - performance
  - networking
  - runtime
dependencies: []
documentation:
  - docs/protocol.md
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - scripts/multi-client-smoke.mjs
  - package.json
  - tests/bootstrap.test.ts
  - DEVELOPMENT.md
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
priority: high
ordinal: 112000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build repeatable evidence for multiplayer quality under realistic host/guest network conditions, then use that evidence to improve movement, ammo presentation, and high-fighter scaling toward a 100-player room target.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A repeatable validation path simulates host/guest latency, jitter, and loss for browser room traffic and reports useful quality metrics.
- [ ] #2 Movement and ammo presentation remain responsive under the chosen impaired network profiles, with regressions caught by automated or scripted validation.
- [ ] #3 A scale validation path attempts large rooms up to the 100-fighter target and records the highest stable result with clear evidence when the target is not reached.
- [ ] #4 Canonical docs or development notes explain how to run the latency and scale validations and how to interpret their output.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-101.1 added the repeatable latency/jitter/state-loss validation path. `bun run validate:multi-client:latency` passed locally on the wan profile with host 16.3 fps, guest 16.9 fps, 8.38 world units of guest movement, +208 state packets, and measured 109-111 ms average one-way message delay.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
