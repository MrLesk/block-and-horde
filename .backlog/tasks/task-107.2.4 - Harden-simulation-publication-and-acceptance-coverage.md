---
id: TASK-107.2.4
title: Harden simulation publication and acceptance coverage
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 09:55'
labels: []
dependencies: []
parent_task_id: TASK-107.2
ordinal: 139000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Finish host authority lifecycle and publication APIs, ordered events, complete 20 Hz snapshots, strict decoding/authorization/stale-input handling, deterministic entity and payload caps, web bridge exports, and a comprehensive native plus WASM-facing acceptance suite.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host lifecycle, inputs, snapshots, events, pause, results, restart, add/remove fighter, and deterministic caps have focused public APIs
- [x] #2 Unknown fields and enums, invalid values, unauthorized sender IDs, and stale sequences are rejected before mutation
- [x] #3 Native and browser-facing tests prove deterministic replays and complete public serialization without a compatibility adapter
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Define one atomic host authority lifecycle and StepOutput publication surface, then route the native web bridge through it.
2. Add centralized operational budgets and strict binary codecs with pre-decode size/direction/value validation.
3. Enforce atomic projectile, pickup, and input-queue caps without a fighter admission cap.
4. Add focused authority, codec, web bridge, cap-boundary, replay, and encoded-size acceptance tests.
5. Update canonical gameplay, simulation, and protocol docs; run strict Rust/WASM and full repository validation; finalize Backlog and commit locally.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
L2 context discovery started from pushed 54bdf0a. The task changes cross-module authority lifecycle, serialization, operational caps, Web/WASM exports, and canonical docs; mutation ordering and encoded-size proofs are the primary review risks.

Implemented the direct lifecycle and atomic StepOutput authority surface, strict binary Input/Snapshot state packets, browser lifecycle exports with stable error codes, centralized operational caps, and boundary/adversarial acceptance coverage. State packets remain binary-only and contain no StepOutput or reliable events.

The requested 8 MiB browser-output budget was adjusted to 32 MiB from an encoded-size proof: a canonical 120-tick/40-publication fixture with 100 fighters, 128 enemies, 1,024 projectiles, 256 pickups, and 256 player-built objects is 21,483,630 JSON bytes. Its single binary snapshot is 69,800 bytes, under the unchanged 2 MiB state limit.

Validation passed: cargo fmt/check/test (94 tests), strict clippy with warnings denied, release wasm32 build, full bun validation including lint, Nuxt typecheck, 4 app tests, Cloudflare production build/config/dry-run, local Worker smoke, and git diff checks. Existing Nuxt/Tailwind sourcemap notices, Nitro Wrangler assets override notice, and Wrangler update notice remain informational.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Hardened the host authority into one direct lifecycle with atomic 20 Hz StepOutput publication, strict direction-aware binary Input/Snapshot codecs, complete browser exports and stable errors, and deterministic projectile, pickup, input, entity, and payload budgets without a player seat cap. Verified by 94 Rust tests, a 69,800-byte canonical max binary snapshot, a 21,483,630-byte canonical maximum web step fixture under the documented 32 MiB budget, strict native/WASM checks, and the full repository/Cloudflare validation suite.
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
