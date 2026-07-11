---
id: TASK-107.2.4
title: Harden simulation publication and acceptance coverage
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 10:45'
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

Independent specification review reopened the task: add lossless Web drainOutput lifecycle output, remove the impossible finite Web-output cap, enforce direct snapshot semantic invariants in the binary codec, and replace the false maximum-output fixture with a named supported 100-peer snapshot fixture.

Specification correction completed. `drainOutput()` now returns full pending StepOutput without advancing; lifecycle events and publications survive restart with continuous event IDs and drain exactly once. The finite Web-output byte cap and post-mutation rejection were removed because StepOutput is a complete local return and player admission is uncapped. Snapshot encode/decode now validates centralized milestone, weapon, inventory, player, acknowledgement, enemy, projectile, pickup, object, wave, revive, and result invariants while allowing legitimate orphan attribution.

This correction supersedes the earlier 32 MiB/21,483,630-byte Web-output note and final-summary claim. No Web-output maximum exists. The supported 100-peer entity fixture proves one complete binary snapshot is 69,800 bytes under the unchanged 2 MiB packet cap; it is not a player maximum.

Correction validation passed: cargo fmt/check/test (99 tests), strict clippy with warnings denied, release wasm32 build, full bun validation including lint, Nuxt typecheck, 4 app tests, Cloudflare production build/config/dry-run, local Worker smoke, and diff checks. Existing Nuxt/Tailwind sourcemap and Nitro Wrangler assets override notices remain informational.

Final semantic-validation review reopened the task for exact result/roster, wave/status, scaled enemy, pickup amount, trigger radius, and canonical arena-object extent invariants plus valid production-phase roundtrips.

Final semantic-validation correction completed. Results now enforce no-player/all-down roster shapes while HostEnded accepts any roster. Waves enforce positive number, budget, exact active count, and status/count consistency; enemies enforce wave-scaled maximum health and activation timing. Pickups use exact stored base amounts, Trip Charge uses exact 1.25 trigger radius, and every fixed-shape arena object uses centralized extents. Production Lobby, Spawning, Active, Cleared, and all three Results shapes round-trip without over-rejection.

Validation passed: cargo fmt/check/test (100 tests), strict clippy with warnings denied, release wasm32 build, full bun validation including lint, Nuxt typecheck, 4 app tests, Cloudflare production build/config/dry-run, local Worker smoke, and diff checks. The corrected supported 100-peer fixture encodes to 69,798 bytes under 2 MiB; it remains a validation target, not an admission maximum.

Final wave semantic review reopened the task to align the endless-wave budget ceiling with the 128-enemy operational cap, validate remaining-plus-existing budget and role introductions, and make the supported 100-peer fixture a reachable late-wave state.

Final wave correction completed: the wave-budget ceiling is directly bound to the 128-active-enemy authority cap; snapshot validation rejects waves where existing enemies plus remaining spawns exceed the wave budget and rejects enemy roles before their introduction wave. The supported 100-peer fixture now uses a reachable wave-100 active state with exactly 128 scaled enemies and encodes to 69,798 bytes. Validation passed with 100 Rust tests, 4 app tests, warning-free Clippy, release WASM, Cloudflare dry-run, Worker smoke, formatting, lint, and typecheck.

Final specification review reopened the task: preserve the canonical 96-enemy per-wave budget independently from the 128-enemy operational spawn guard, while retaining strict snapshot wave-budget and role-introduction validation. Rebuild and remeasure the supported 100-peer late-wave fixture with 96 production-valid enemies.

Final specification correction completed. The canonical endless-wave budget ceiling remains 96 and is deliberately independent from the 128-enemy operational spawn safety cap. Strict snapshot validation still rejects existing-plus-remaining counts above the wave budget and roles before their introduction wave. The supported 100-peer wave-100 Active fixture now contains exactly 96 enemies at exact scaled health and encodes to 69,254 bytes. Validation passed with 100 Rust tests, 4 app tests, warning-free Clippy, release WASM, Cloudflare dry-run, Worker smoke, formatting, lint, and typecheck.

Final quality review reopened the task: replace repeated projectile, pickup, and enemy scans with authoritative O(1) live counts maintained only at the stable-entity registry boundary; prove exact spawn, despawn, restart, and cap behavior; and enforce the exact coupling between revive progress and reviver identity on snapshot encode and decode.

Final quality correction completed. EntityRegistry now owns exact O(1) live counts for enemies, projectiles, and pickups; only central stable-entity registration and despawn update them after inspecting components, and invalid duplicate, missing, underflow, or failed-despawn mutations cannot silently drift counts. Player fire, Spitter fire, pickup drops, wave spawning, and TestApi count access use the counters. Tests prove exact spawn, despawn, restart, capacity, and snapshot-count agreement. Revive validation now accepts only null reviver with zero progress or a different alive reviver with progress 1 through 179; encode and decode regressions cover both invalid pairings and both valid boundary shapes. Validation passed with 101 Rust tests, 4 app tests, warning-free Clippy, release WASM, Cloudflare dry-run, Worker smoke, formatting, lint, and typecheck.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Hardened authoritative simulation publication and snapshot acceptance with strict canonical semantics, O(1) centralized enemy/projectile/pickup counts, atomic capacity behavior, exact revive-state coupling, production lifecycle/result coverage, and a reachable 100-peer late-wave fixture. Verified by 101 Rust tests, 4 app tests, warning-free Clippy, release WASM, Cloudflare dry-run and Worker smoke; the supported fixture encodes to 69,254 bytes.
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
