---
id: TASK-106.1
title: Record the Bevy-rendered game stack contract
status: Done
assignee:
  - Codex
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:06'
labels:
  - bevy
  - renderer
  - docs
  - architecture
dependencies: []
documentation:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/setup.md
modified_files:
  - docs/stack.md
  - docs/bevy-lightyear-runtime.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/protocol.md
  - docs/setup.md
  - tests/game-rendering.test.ts
  - .backlog/tasks/task-106.1 - Record-the-Bevy-rendered-game-stack-contract.md
parent_task_id: TASK-106
priority: high
ordinal: 123000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the stack decision explicit before implementation work: Block & Horde should move from Bevy gameplay plus PixiJS presentation to a Bevy-rendered browser game. Update canonical docs so future implementers know which parts Bevy owns, which parts Nuxt/TypeScript still own, and which PixiJS concepts are being retired. This task should not implement runtime rendering code; it defines the current architecture target for the migration while preserving the host-browser authority, WebRTC/Lightyear room topology, and Cloudflare signaling-only boundary.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 docs/stack.md states Bevy is the target active game scene runtime and presentation owner for the migrated game, while Nuxt remains the website/lobby/shell/signaling surface.
- [x] #2 docs/bevy-lightyear-runtime.md no longer describes the Bevy runtime as permanently headless; it describes the migration target and any still-open implementation gaps in current-state language.
- [x] #3 docs/visual-language.md keeps the 2D top-down art direction and asset workflow compatible with Bevy rendering without exposing PixiJS as the canonical renderer.
- [x] #4 docs/protocol.md and docs/simulation.md preserve host-browser authority, guest input, Lightyear raw-link transport, and renderer-facing snapshot concepts only where still needed by the migration.
- [x] #5 The task records unresolved implementation questions explicitly instead of pretending the renderer migration is already complete.
- [x] #6 No runtime code or dependency changes are made in this documentation-only stack contract slice.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update `docs/stack.md` so Bevy is the target game scene runtime and presentation owner for the migrated game, while Nuxt/TypeScript remain responsible for website, lobby, browser shell, signaling endpoints, input capture, audio bridge, and mounting/cleanup. Keep Cloudflare signaling-only and host-browser authority unchanged.
2. Update `docs/bevy-lightyear-runtime.md` to stop describing Bevy as permanently headless. Describe the current gameplay/Lightyear capabilities, the Bevy-rendered presentation target, and the implementation gaps that remain for TASK-106.2 through TASK-106.6.
3. Update `docs/visual-language.md` so the art and asset workflow is renderer-neutral/Bevy-compatible instead of PixiJS-specific, while keeping the 2D top-down generated raster asset direction and player-facing readability rules intact.
4. Update `docs/simulation.md` and `docs/protocol.md` to remove PixiJS-specific presentation language while preserving the host-authoritative simulation boundary, Lightyear raw-link traffic, guest prediction/interpolation, and presentation-only terrain/effects rules.
5. Do not change runtime code, dependencies, generated WASM, asset files, or manifests in this documentation-only slice. Validate with typecheck, lint, tests, format/diff checks, then check TASK-106.1 AC/DoD and commit only the docs/task files.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation passed after updating the old PixiJS doc-boundary assertion: `bunx vitest run tests/game-rendering.test.ts --testNamePattern "canonical docs"`, `bun run typecheck`, `bun run lint`, `bun run format:check`, and `bun run test`. The only non-doc file changed is `tests/game-rendering.test.ts`, which now asserts the Bevy presentation target instead of the retired PixiJS canonical-doc contract.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Recorded the Bevy-rendered game stack contract. `docs/stack.md` now identifies Bevy as the canonical game-scene runtime and presentation owner, with remaining PixiJS scene code documented as migration residue to retire after parity. `docs/bevy-lightyear-runtime.md` no longer frames Bevy as permanently headless; it records the current gameplay/Lightyear capabilities and the remaining Bevy presentation implementation gaps. `docs/visual-language.md`, `docs/simulation.md`, `docs/protocol.md`, and `docs/setup.md` were updated to use renderer-neutral or Bevy-compatible presentation language while preserving host-browser authority, Lightyear raw-link traffic, guest input, prediction/interpolation, and presentation-only terrain/effects boundaries. Updated the canonical docs boundary test to assert the new Bevy presentation target. Validation passed: focused canonical-doc rendering test, typecheck, lint, full test suite, and format/diff check.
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
