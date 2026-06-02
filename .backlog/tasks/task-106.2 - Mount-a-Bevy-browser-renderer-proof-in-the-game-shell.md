---
id: TASK-106.2
title: Mount a Bevy browser renderer proof in the game shell
status: Done
assignee:
  - Codex
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:20'
labels:
  - bevy
  - renderer
  - runtime
dependencies:
  - TASK-106.1
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
modified_files:
  - app/components/game/runtime/
  - app/game/bevy-core/
  - game-bevy/
  - tests/
  - docs/bevy-lightyear-runtime.md
  - docs/setup.md
parent_task_id: TASK-106
priority: high
ordinal: 124000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the first runtime proof that the browser game shell can mount a Bevy-rendered canvas for Block & Horde without changing gameplay authority. This slice should establish the Bevy browser rendering bootstrap, canvas ownership, resize/focus/cleanup lifecycle, and asset-loading path needed for later arena/entity rendering. It should avoid keeping a player-facing Pixi fallback; if the proof is not yet product-ready, keep it behind test/dev routing or a clearly scoped migration harness rather than dual player runtime behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Bevy browser renderer bootstrap can mount inside the existing Nuxt client-only game shell lifecycle with deterministic start, resize, focus/blur, and destroy behavior.
- [x] #2 The Bevy renderer proof can load or reference committed PNG game assets from /assets/game/v1 without duplicating asset ownership outside the manifest/source attribution model.
- [x] #3 The proof renders a nonblank canvas in automated browser smoke or equivalent test evidence, with no gameplay authority moved into Cloudflare or TypeScript UI state.
- [x] #4 The existing Bevy gameplay authority and Lightyear room code remain intact; this slice is presentation bootstrap only.
- [x] #5 Tests or smoke evidence cover mount/destroy lifecycle and nonblank rendering, and docs note the new renderer bootstrap status.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a presentation-only Bevy/WASM proof in `game-bevy` that owns bootstrap state, resize/focus/destroy lifecycle state, frame counting, and committed `/assets/game/v1` PNG asset references without touching gameplay or Lightyear systems.
2. Add a TypeScript Bevy presentation wrapper/canvas harness under `app/game/bevy-core/` that loads the existing generated WASM module, mounts one canvas into a provided host element, renders a nonblank proof frame from Bevy-authored frame data, resizes deterministically, tracks focus/blur, and destroys cleanly.
3. Wire the harness into `GameRuntimeShell.vue` behind an explicit migration query flag so the existing player-facing runtime path remains unchanged while the existing Nuxt client-only shell owns lifecycle mounting.
4. Add focused tests for the WASM proof frame contract, canvas lifecycle/nonblank evidence, and game-shell migration harness wiring; update existing runtime tests away from Pixi-specific assumptions only where this proof changes the canonical renderer direction.
5. Update `docs/bevy-lightyear-runtime.md` and `docs/setup.md` to describe the Bevy presentation bootstrap proof and its validation path, then run targeted tests plus full typecheck, lint, test, and format checks before finalizing the task.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the Bevy presentation proof as a separate Bevy/WASM app and Nuxt migration harness. The proof owns frame count, resize/focus/destroy state, and committed `/assets/game/v1` PNG references; the shell mount is gated by `/game?bevyRendererProof=1` and does not create gameplay runtime, room, input, or Cloudflare state.

Validation passed: `bun run build:game-bevy`, `bunx vitest run tests/bevy-presentation-proof.test.ts`, `bunx vitest run tests/game-runtime.test.ts --testNamePattern "game route runtime mount"`, `bun run typecheck`, `bun run check:game-bevy`, `bun run lint`, `bun run test`, and `bun run format:check`. In-app browser smoke loaded `http://127.0.0.1:8787/game?bevyRendererProof=1`, found exactly one visible `canvas[data-bevy-presentation-proof="true"]` sized `1246x686`, and reported no console errors; browser screenshot/canvas method capture was unavailable in this runtime, so nonblank paint evidence is covered by the automated fake-canvas draw test.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
## Summary
- Added a presentation-only `BevyPresentationProof` WASM binding with Bevy-owned lifecycle state, frame output, and committed arena PNG asset references.
- Added a TypeScript canvas harness and Nuxt `BevyPresentationProofHarness` mounted behind `/game?bevyRendererProof=1`, keeping playable runtime and gameplay authority unchanged.
- Added focused tests for WASM frame data, asset references, nonblank draw commands, resize/focus/destroy behavior, and shell wiring; updated Bevy runtime/setup docs with the proof route and validation command.

## Validation
- `bun run build:game-bevy`
- `bunx vitest run tests/bevy-presentation-proof.test.ts`
- `bunx vitest run tests/game-runtime.test.ts --testNamePattern "game route runtime mount"`
- `bun run typecheck`
- `bun run check:game-bevy`
- `bun run lint`
- `bun run test`
- `bun run format:check`
- In-app browser DOM smoke for `/game?bevyRendererProof=1`: one visible proof canvas mounted, no console errors.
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
