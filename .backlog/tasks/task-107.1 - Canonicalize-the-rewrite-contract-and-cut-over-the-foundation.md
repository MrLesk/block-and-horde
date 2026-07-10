---
id: TASK-107.1
title: Canonicalize the rewrite contract and cut over the foundation
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 22:50'
updated_date: '2026-07-10 23:24'
labels: []
dependencies: []
parent_task_id: TASK-107
ordinal: 130000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Update gameplay, stack, simulation, protocol, and visual documentation to the approved rewrite contract. Then delete the old application and game runtime, generated bridge, signaling code, and obsolete tests, replacing them with a minimal compiling Nuxt shell, one focused Rust crate with simulation, presentation, network, and web modules, and empty test harnesses. Preserve approved assets and unrelated worktree edits.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Canonical docs define the approved arsenal, Momentum, defense, enemy, network, and Cloudflare rules without obsolete terminology
- [x] #2 No legacy renderer, runtime adapter, generated bridge, compatibility path, or obsolete test remains
- [x] #3 The new Nuxt shell and Rust workspace compile and the retained validation entrypoints run
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Rewrite the five canonical contract documents from the approved plan.
2. Inventory user-owned dirty files and retained assets so the cutover does not overwrite unrelated work.
3. Remove old runtime, bridge, signaling, and tests; create one Nuxt shell and one Rust crate with the four required modules.
4. Restore minimal build, lint, typecheck, Rust, Cloudflare, and smoke harnesses.
5. Validate, self-review, and commit the phase; leave pushing to the controller after independent review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Rewrote the gameplay, stack, simulation, protocol, and visual contracts; removed the old browser runtime, generated WASM bridge, signaling implementation, and obsolete tests; added the minimal Nuxt route shell, four-module Rust/WASM Bevy crate, signaling placeholder, and foundation validation harness. Validation passed: bun run validate; bun run dev with HTTP checks for /, /game, and /api/signaling.

Spec-review follow-up removed the tracked Pixi pivot evidence tree, obsolete AGENT-SPAWN-NOTES.md, and the complete repository-local PixiJS skill suite. skills-lock.json now retains only the Nuxt skill. A scoped search found no remaining Pixi/Three renderer guidance outside Backlog history and approved asset-source/runtime records. Validation passed: jq lockfile check, scoped renderer-reference audit, asset-tree preservation check, and bun run validate.

Quality review reopened TASK-107.1 to align the Rust MSRV, correct operator-facing README deployment truth, and strengthen Worker smoke coverage for Nuxt client asset delivery.

Quality-review follow-up raised the Rust crate MSRV to 1.89 and aligned README.md, DEVELOPMENT.md, docs/setup.md, and docs/stack.md. The foundation test now enforces the Cargo MSRV and all four documentation references. README.md now describes only the deployable static Nuxt shell, route entry points, signaling-unavailable 503 response, absent Durable Object binding, exact prerequisites, local setup, validation, and deployment commands. Worker smoke now parses the built shell for hashed Nuxt JavaScript and CSS assets, fetches both, and verifies 200 responses, expected content types, and non-empty bodies. Targeted Cargo metadata, Vitest, fresh Cloudflare build, and Worker smoke passed; bun run validate passed.

Approved minor-review follow-up removed wasm-bindgen-cli from README.md, DEVELOPMENT.md, and docs/setup.md because the WASM build invokes cargo directly and does not run the CLI. docs/setup.md now labels 0.2.121 explicitly as the wasm-bindgen Rust crate; the Cargo dependency pin and stack contract remain unchanged. Targeted prerequisite search passed, bun run test:app passed with 4 tests, and bun run format:check passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Canonicalized the approved rewrite contract and replaced the previous implementation with a compiling Nuxt, Rust/WASM Bevy, and Cloudflare foundation. Verified lint, strict typecheck, Rust check/format/tests/WASM build, Vitest, Cloudflare dry-run, production Worker smoke, local dev proxy routes, and diff whitespace.

Follow-up review cleanup also removed noncanonical Pixi/Three evidence and tooling while preserving Nuxt skill metadata and approved game assets.

Quality review also aligned the supported Rust MSRV, corrected operator deployment truth, and added real Nuxt client-asset delivery coverage to Worker smoke.

The final minor review removed the unused wasm-bindgen CLI prerequisite while retaining the pinned Rust crate contract.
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
