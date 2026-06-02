---
id: TASK-106.3
title: Render the arena tilemap and static props in Bevy
status: Done
assignee:
  - Codex
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:28'
labels:
  - bevy
  - renderer
  - arena
  - assets
dependencies:
  - TASK-106.2
documentation:
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
  - docs/bevy-lightyear-runtime.md
modified_files:
  - game-bevy/
  - app/game/assets/
  - app/game/bevy-core/
  - tests/
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
parent_task_id: TASK-106
priority: high
ordinal: 125000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Port the existing arena presentation work into the Bevy-rendered path. The arena should use the committed terrain tile variants, wall blocks, corner blocks, entrance/door markers, spawn marker, floor decals, crates, barrels, buildable walls, and placed barrels as Bevy-rendered 2D assets while preserving Bevy-owned gameplay collision and authoritative arena object state. Terrain remains presentation-only unless a future canonical gameplay rule says otherwise.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Bevy-rendered path displays a deterministic multi-tile arena floor using the committed terrain variants without creating terrain collision, movement cost, cover, or damage rules.
- [x] #2 Static arena walls, corners, entrance/door markers, spawn marker, crates, barrels, buildable walls, and placed barrels use committed project-owned PNG assets with correct layering, scale, and transparent edges.
- [x] #3 Bevy-owned arena object snapshots determine dynamic prop/buildable placement; presentation does not invent, remove, or mutate gameplay objects.
- [x] #4 Zombies can still enter through arena entrances, and the visual door/entrance markers match the playable wall gaps.
- [x] #5 Focused tests or browser smoke evidence cover deterministic tile selection, static prop rendering, and absence of gameplay-state mutation from presentation.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the existing `BevyPresentationProof` frame contract in `game-bevy` from a tile-only proof into an arena presentation frame: deterministic 35-world-unit floor tiles using the four committed terrain variants, deterministic floor decal sprites, four visual-only wall-corner sprites, and snapshot-driven arena object sprites.
2. Add a presentation arena-object input method that accepts Bevy/adapter arena object snapshots and maps only those snapshots into wall, entrance, spawn, crate, barrel, buildable-wall, and placed-barrel sprites. Static corner/decal sprites remain presentation-only and no terrain/corner/decal data is added to gameplay snapshots.
3. Update the TypeScript WASM wrapper and canvas renderer to load the full arena PNG asset set, pass arena object snapshots into the Bevy presentation proof, draw sprites in z-index order with world-to-canvas scaling, and expose a `setArenaObjects` lifecycle method for later room wiring.
4. Keep the opt-in `/game?bevyRendererProof=1` harness as a migration harness by feeding it the canonical local arena object layout for visual proof, while tests verify the real snapshot-driven path with Bevy gameplay snapshots.
5. Add focused tests for deterministic tile/decal selection, committed asset coverage, static corner and prop sprite mapping, buildable wall/placed barrel assets, entrance marker alignment, and proof rendering without mutating Bevy gameplay snapshots. Update `docs/visual-language.md`, `docs/gameplay.md`, and `docs/simulation.md` with current-state Bevy presentation wording, then run targeted and full validation before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the arena presentation slice in the Bevy/WASM proof path. The frame now emits 196 deterministic terrain tiles using the four committed floor variants, deterministic floor decals, four visual-only wall-corner sprites, and snapshot-driven arena object sprites for walls, entrances, spawn marker, crates, barrels, buildable walls, and placed barrels. Terrain, decals, and corner sprites remain presentation-only and are not added to gameplay snapshots.

Validation passed: `bun run build:game-bevy`, `bunx vitest run tests/bevy-presentation-proof.test.ts`, `bunx vitest run tests/game-runtime.test.ts --testNamePattern "game route runtime mount"`, `bun run check:game-bevy`, `bun run typecheck`, `bun run lint`, `bun run test`, and `bun run format:check`. In-app browser smoke loaded `/game?bevyRendererProof=1`, found exactly one visible proof canvas sized `523x845`, and reported no warning/error console logs.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
## Summary
- Extended the Bevy/WASM presentation proof from a simple canvas proof into an arena frame with deterministic floor tiles, floor decals, visual wall corners, and snapshot-driven arena object sprites.
- Updated the TypeScript wrapper/canvas harness to pass arena object snapshots, load the full committed arena PNG set, and draw world-space sprites in depth order.
- Fed the opt-in proof route the canonical local arena object layout and added tests for deterministic tile selection, static prop rendering, buildable wall/placed barrel assets, entrance alignment, and no gameplay snapshot mutation.
- Updated visual/gameplay/simulation/Bevy runtime docs with the current arena presentation boundary.

## Validation
- `bun run build:game-bevy`
- `bunx vitest run tests/bevy-presentation-proof.test.ts`
- `bunx vitest run tests/game-runtime.test.ts --testNamePattern "game route runtime mount"`
- `bun run check:game-bevy`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `bun run format:check`
- In-app browser DOM smoke for `/game?bevyRendererProof=1`: one visible proof canvas, no warning/error console logs.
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
