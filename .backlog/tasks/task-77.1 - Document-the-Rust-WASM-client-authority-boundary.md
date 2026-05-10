---
id: TASK-77.1
title: Document the Rust/WASM client authority boundary
status: Done
assignee:
  - '@codex'
created_date: '2026-05-10 13:24'
updated_date: '2026-05-10 13:28'
labels:
  - docs
  - architecture
  - wasm
dependencies: []
documentation:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/gameplay.md
  - README.md
modified_files:
  - docs/stack.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/gameplay.md
  - README.md
parent_task_id: TASK-77
priority: high
ordinal: 44000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update canonical documentation so the current product architecture is the backend-independent client model. The docs must state that the downloaded browser client contains the full playable game, offline local play does not require Cloudflare, the host browser remains authoritative for multiplayer, and the Rust/WASM core owns fixed-tick gameplay and gameplay-relevant physics behind an input/snapshot/event contract. TypeScript remains responsible for UI, rendering, input, WebRTC, signaling integration, and presentation-only local effects.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docs/stack.md states the downloadable client, Rust/WASM core, TypeScript browser shell, offline play, and Cloudflare-only hosting/signaling boundaries as current architecture.
- [x] #2 docs/simulation.md no longer describes the authoritative simulation as a TypeScript module and instead defines the Rust/WASM game core boundary.
- [x] #3 docs/protocol.md describes local offline play and online guest play as consumers of the same input/snapshot/event authority contract.
- [x] #4 Documentation avoids fallback, compatibility, phased-roadmap, or migration-history language.
- [x] #5 The parent task records this documentation task as the first implementation step.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update docs/stack.md to make the downloadable browser client the primary product boundary: Rust/WASM owns fixed-tick gameplay and gameplay-relevant 2D physics; TypeScript owns Nuxt/Vue UI, Three.js rendering, input, WebRTC, signaling integration, and presentation-only local effects; Cloudflare owns hosting and signaling only.
2. Update docs/simulation.md so the authoritative simulation is the Rust/WASM game core, exposed through a narrow input-command, tick, snapshot, and event bridge consumed by local offline play and online host play.
3. Update docs/protocol.md to state that offline local play and online multiplayer use the same authority contract: local UI behaves like a client of the local authority, guests behave like clients of the host authority, and neither UI nor guests own gameplay outcomes.
4. Scan the edited docs for fallback, compatibility, migration-history, roadmap, or phased language.
5. Run documentation-safe validation and broader project checks when practical, then update Backlog acceptance criteria and final summary.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Updated docs/stack.md, docs/simulation.md, docs/protocol.md, docs/gameplay.md, and README.md to reflect the backend-independent browser client architecture. Rust/WASM is now the authoritative game core boundary for fixed-tick gameplay and gameplay-relevant 2D physics. TypeScript is documented as the UI/rendering/input/networking shell with presentation-only local effects. Offline local play and online host play now use the same input-command to snapshot/event authority contract in the docs.

Validation passed: git diff --check, bun run lint, bun run typecheck, and bun run test. Consistency scan found no remaining fixed-tick TypeScript module, TypeScript-owned gameplay physics, JS Rapier ownership, host simulation, fallback, compatibility, migration-history, or phased-roadmap language in the edited docs; remaining uses of words such as phase/previous are protocol or gameplay terms.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Created the TASK-77 implementation breakdown for the Rust/WASM client-authority migration.
- Updated docs/stack.md to make the downloaded browser client, Rust/WASM game core, TypeScript shell, offline local play, and Cloudflare-only hosting/signaling boundary canonical.
- Updated docs/simulation.md and docs/protocol.md so local offline play and online host/guest play consume the same input-command to snapshot/event authority contract.
- Updated docs/gameplay.md and README.md to align player/product language with the game authority model.

Validation:
- git diff --check
- bun run lint
- bun run typecheck
- bun run test
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
