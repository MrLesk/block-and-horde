---
id: TASK-85
title: Pivot game room back to PixiJS 2D rendering
status: Done
assignee:
  - Codex
created_date: '2026-05-12 19:23'
updated_date: '2026-05-12 23:44'
labels:
  - architecture
  - rendering
  - gameplay
  - visual-design
  - docs
milestone: m-1
dependencies: []
references:
  - docs/design/pixi-2d-pivot/current/current-ui-contact-sheet.png
  - docs/design/pixi-2d-pivot/imagegen/imagegen-ui-direction-board.png
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/gameplay.md
  - docs/setup.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - docs/stack.md
  - docs/visual-language.md
  - docs/simulation.md
  - docs/setup.md
  - AGENTS.md
  - package.json
  - bun.lock
  - app/game/rendering
  - app/components/game/runtime
  - assets/source/game
  - public/assets/game
  - tests
priority: high
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Parent initiative for replacing the current Three.js game scene with a PixiJS v8 2D sprite renderer while preserving the Rust/WASM authority, 2D gameplay physics, Vue HUD, Nuxt shell, WebRTC room model, and Cloudflare-only signaling boundary. The result should be a polished browser-first 2D arena presentation that can support hundreds of active players and thousands of zombies through renderer-owned batching, pooling, culling, and level-of-detail rules. Do not keep Three.js as a gameplay renderer fallback. All new game sprites, visual mockups, sprite sheets, and asset source art created for this pivot must be generated with Codex image generation/imagegen and then reviewed through the task that creates or integrates them. Each implementation child task must verify its own work with focused automated tests and, when it changes user-visible/runtime output, browser evidence from the relevant route or preview; there is no separate final verification task to compensate for missing verification in earlier tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Canonical docs identify PixiJS v8 as the game scene renderer and remove Three.js as the supported gameplay renderer path.
- [x] #2 New or replaced sprites, mockups, sprite sheets, and runtime visual assets for this pivot are generated with Codex image generation/imagegen.
- [x] #3 The playable game route renders the arena through a PixiJS-backed renderer that consumes Rust/WASM authority snapshots and events without mutating gameplay state.
- [x] #4 The renderer has explicit scale targets for hundreds of players and thousands of zombies through batching, pooling, culling, and appropriate level-of-detail behavior.
- [x] #5 The pivot removes active Three.js gameplay-renderer code instead of keeping dual renderer switches, compatibility fallbacks, or 3D runtime shims.
- [x] #6 Player-facing in-game UI stays minimal under high player counts, with player identity and gameplay-relevant per-player status shown as compact overhead labels anchored to player sprites instead of persistent roster/dashboard panels.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Complete TASK-85.1 to make the PixiJS v8 2D renderer decision canonical in docs and agent instructions.
2. Complete TASK-85.2 to generate and package the 2D visual direction and runtime sprite assets using Codex image generation/imagegen.
3. Complete TASK-85.3 to replace the Three.js runtime renderer with a PixiJS-backed createGameSceneRenderer path and remove 3D fallback code.
4. Complete TASK-85.4 to harden the PixiJS renderer for dense rooms with pooling, batching, culling, and level-of-detail behavior.
5. Finalize this parent only after each child task has satisfied its own task-specific DoD.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references for this initiative are visual guidance only. The source of truth is the written acceptance criteria, Definition of Done, docs/design/pixi-2d-pivot/README.md, and canonical docs; generated image text and details must not override those written requirements.

Parent closeout after all child tasks TASK-85.1 through TASK-85.4 reached Done. Supervisor validation after TASK-85.4 passed: `bunx vitest run tests/game-rendering.test.ts tests/game-runtime.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`. Dense TASK-85.4 evidence was reviewed by rendering the SVG evidence through local headless Chrome for visual inspection.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the PixiJS 2D renderer pivot parent initiative.

Child verification:
- TASK-85.1 canonicalized active docs around PixiJS v8 2D rendering, overhead player information, minimal active-play HUD chrome, imagegen asset rules, and no Three.js gameplay renderer fallback.
- TASK-85.2 generated the 2D runtime asset pack with Codex imagegen, deterministic export tooling, manifest coverage, attribution, contact sheet, and combat-scale preview evidence.
- TASK-85.3 replaced the active Three.js game scene with PixiJS-backed `createGameSceneRenderer`, removed Three.js runtime renderer code, verified active playable-route Pixi canvas behavior, and saved mixed local/remote overhead-label evidence.
- TASK-85.4 added renderer-owned dense-scene budgets, pooling, culling/LOD, ParticleContainer overflow for dense zombies, and label prioritization for P1-P16 local markers vs remote online names, with synthetic dense-scene evidence showing mixed local markers, remote names, and zombie density in one frame.

Parent verification:
- `bun run lint` passed.
- `bun run typecheck` passed.
- `bun run test` passed.
- `git diff --check` passed.
- Focused renderer/runtime tests passed.
- Child evidence covers generated assets, playable Pixi output, minimal global HUD behavior, overhead player information, dense online play, and up to 16 local same-computer players.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
- [x] #6 All child tasks TASK-85.1 through TASK-85.4 are Done with their own acceptance criteria and Definition of Done satisfied.
- [x] #7 Parent final summary records the verification evidence produced by each child task.
- [x] #8 Whitespace/diff check passes or limitation documented.
- [x] #9 Parent verification summary confirms child evidence covers minimal HUD behavior and overhead player information for dense online play and up to 16 local players.
<!-- DOD:END -->
