---
id: TASK-107
title: Rebuild Block & Horde from the canonical product contract
status: In Progress
assignee:
  - '@codex'
created_date: '2026-07-10 22:49'
updated_date: '2026-07-11 16:50'
labels: []
dependencies: []
ordinal: 129000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the existing runtime with one clean browser-first implementation: Nuxt owns the website and room UX, Rust/WASM Bevy owns fixed-tick gameplay and game-scene presentation, Lightyear carries host-authored gameplay over direct WebRTC, and Cloudflare provides static hosting plus hibernating signaling only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The legacy runtime, adapters, generated bridges, signaling implementation, and obsolete tests are removed instead of migrated
- [x] #2 Local and invite play use the same host-authority contract and the complete fight-build-survive loop is playable
- [x] #3 Online rooms use STUN-only direct WebRTC and show the canonical unsupported-network outcome when direct connection fails
- [x] #4 Cloudflare handles static delivery and signaling without simulating or relaying gameplay
- [ ] #5 Canonical docs, tests, operator docs, and validation commands describe and prove the shipped implementation
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Canonicalize product, architecture, protocol, simulation, and visual contracts and cut over to a clean compiling foundation.
2. Implement and test deterministic Rust gameplay plus serialized public contracts.
3. Build the Bevy presentation and Nuxt player flows with all local control modes.
4. Implement direct WebRTC gameplay rooms and hibernating Cloudflare signaling.
5. Produce and integrate original missing assets, then audit all retained assets.
6. Run the full local, browser, network, scale, Cloudflare, and operator validation suite.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completion audit reopened the rewrite: current source and unit coverage are strong, but guest-side movement/weapon feedback prediction, DataChannel health pings, real browser failure/retry proof, STUN candidate proof, and browser impairment proof require direct evidence. Historical commit subjects also require a separate destructive-history decision because current repository policy prohibits those references.

Completion-audit hardening is implemented and fully validated. The only remaining acceptance issue is repository history: two pre-rewrite commit subjects contain prohibited external-reference language. Current tracked files are clean. Correcting history requires an explicit destructive rewrite and force-push decision.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the prior runtime with the complete canonical Block & Horde implementation. Nuxt owns site, lobby, input, and browser lifecycle; one Rust/WASM Bevy crate owns deterministic 60 Hz host authority, collision, the endless fight-build-survive loop, and production sprite presentation; Lightyear raw links carry direct binary gameplay over exact STUN-only WebRTC channels; and a hibernating SQLite Durable Object handles structural room signaling only. The shipped game includes four enemies, ten weapons/tools, freeform destructible defenses, explosions, revives, run-local Momentum progression, endless waves, sixteen-local-player support, direct online rooms, unsupported-network UX, original audited assets, gesture-gated audio, results, and same-room restart. All canonical docs, operator docs, tests, real-browser smokes, 100-peer synthetic validation, Cloudflare Free boundaries, and deployment dry-run pass.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
- [x] #7 Eight-browser smoke and 100-peer synthetic transport validation evidence is recorded
<!-- DOD:END -->
