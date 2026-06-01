---
id: TASK-101.1
title: Add repeatable host guest network impairment validation
status: Done
assignee:
  - Codex
created_date: '2026-06-01 06:47'
updated_date: '2026-06-01 06:53'
labels:
  - multiplayer
  - networking
  - validation
dependencies: []
documentation:
  - DEVELOPMENT.md
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - scripts/multi-client-smoke.mjs
  - package.json
  - tests/bootstrap.test.ts
  - DEVELOPMENT.md
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
parent_task_id: TASK-101
priority: high
ordinal: 113000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a repeatable validation path for browser rooms that can impair host/guest room traffic with latency, jitter, and loss, then report metrics useful enough to drive movement and scale work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The validation can run locally without manual browser setup and can apply at least latency and jitter to host/guest room traffic.
- [x] #2 The validation output reports connection, movement, firing, restart, and leave quality signals under the impaired profile.
- [x] #3 The validation is integrated with existing multiplayer smoke conventions rather than creating a separate unrelated workflow.
- [x] #4 Documentation records the command and the network profile semantics.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing multi-client browser smoke harness instead of creating a separate tool.
2. Add deterministic harness-only DataChannel impairment for latency, jitter, and unreliable state-channel loss.
3. Report pass-time network and smoothness metrics so later movement/ammo work has a baseline.
4. Document the latency command and profile semantics, then validate with the new package script.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Chrome DevTools network throttling is not a reliable way to impair localhost WebRTC DataChannels, so the harness now patches DataChannel send in the injected smoke script. Delay and jitter apply to both reliable control and unreliable state channels; random loss applies only to bh-state-v1 because the control channel is ordered/reliable. The wan profile passed locally with host 16.3 fps, guest 16.9 fps, 8.38 world units of guest movement, +208 state packets, and measured 109-111 ms average one-way delay with 2% configured state-channel loss.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added repeatable host/guest network impairment to the existing multi-client browser harness. The harness now supports named network profiles and explicit latency, jitter, loss, and seed overrides; it delays both control and state DataChannel traffic and drops only unreliable state-channel packets. Passing runs print movement, render cadence, state packet, and delivered/dropped/delayed network metrics. Added `validate:multi-client:latency` and documented the command/profile semantics in development and setup docs. Verification passed with targeted Vitest checks, typecheck, lint, full tests, format/diff check, and `bun run validate:multi-client:latency`.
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
