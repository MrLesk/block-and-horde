---
id: TASK-101
title: Validate and improve networked room latency and scale
status: In Progress
assignee:
  - Codex
created_date: '2026-06-01 06:47'
updated_date: '2026-06-01 07:02'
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
  - app/components/game/runtime/online-guest-prediction.ts
  - tests/game-runtime.test.ts
  - docs/protocol.md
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
- [x] #2 Movement and ammo presentation remain responsive under the chosen impaired network profiles, with regressions caught by automated or scripted validation.
- [ ] #3 A scale validation path attempts large rooms up to the 100-fighter target and records the highest stable result with clear evidence when the target is not reached.
- [ ] #4 Canonical docs or development notes explain how to run the latency and scale validations and how to interpret their output.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the repeatable network impairment harness as the validation baseline (`bun run validate:multi-client:latency`).
2. Improve guest-side presentation prediction in `app/components/game/runtime/online-guest-prediction.ts` by replaying unacknowledged guest inputs over a bounded latency window instead of applying only the latest input for a small elapsed-time slice.
3. Make predicted guest weapon state visible immediately: current weapon, ammo, cooldown, fire intent, and predicted projectiles should reflect unacknowledged inputs while leaving authoritative snapshots immutable.
4. Add focused unit coverage in `tests/game-runtime.test.ts` for multi-input prediction and ammo/cooldown presentation.
5. Extend the multi-client latency validation to catch movement/network regressions under the `wan` profile, then run targeted tests plus lint/typecheck/test/latency validation before finalizing this slice.
6. After movement/ammo is stable, continue to the scale-validation acceptance criterion toward the 100-fighter target.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
TASK-101.1 added the repeatable latency/jitter/state-loss validation path. `bun run validate:multi-client:latency` passed locally on the wan profile with host 16.3 fps, guest 16.9 fps, 8.38 world units of guest movement, +208 state packets, and measured 109-111 ms average one-way message delay.

Movement/ammo slice: guest presentation prediction now replays a bounded window of unacknowledged local inputs for the current guest, updates predicted movement/aim/current weapon/ammo/cooldown/firing state, and keeps temporary predicted projectiles presentation-only. Validation passed: targeted Vitest for runtime/session/Lightyear transport, typecheck, format:check, lint, full `bun run test`, and `bun run validate:multi-client:latency` on the `wan` profile with host 24.5 fps, guest 23.9 fps, 9.26 world units of guest movement, +228 state packets, and 109-111 ms average one-way impairment.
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
