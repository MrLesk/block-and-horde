---
id: TASK-85.1
title: Canonicalize the PixiJS 2D renderer stack
status: In Progress
assignee:
  - Codex
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 21:18'
labels:
  - architecture
  - rendering
  - docs
  - visual-design
milestone: m-1
dependencies: []
references:
  - docs/design/pixi-2d-pivot/current/current-ui-contact-sheet.png
  - docs/design/pixi-2d-pivot/imagegen/imagegen-ui-direction-board.png
documentation:
  - docs/stack.md
  - docs/visual-language.md
  - docs/setup.md
  - docs/simulation.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - docs/stack.md
  - docs/visual-language.md
  - docs/setup.md
  - docs/simulation.md
  - AGENTS.md
  - tests
parent_task_id: TASK-85
priority: high
ordinal: 1100
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the current canonical Three.js renderer decision with a PixiJS v8 2D sprite-rendering stack in the project docs and agent-facing instructions. The current product decision is that gameplay remains Rust/WASM-owned 2D simulation and physics, while the browser renderer presents the arena with 2D sprites, sprite sheets, batching, culling, particles, and screen/world-space polish. Do not preserve Three.js as a runtime fallback or supported gameplay renderer. Record that any new or replaced sprites, mockups, sprite sheets, and runtime visual source art for the pivot must be generated with Codex image generation/imagegen and verified by the task that creates or integrates it. Do not scope touchscreen controls into this renderer pivot; touchscreen controls are tracked separately.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 docs/stack.md identifies PixiJS v8 as the game scene renderer and describes 2D sprite rendering over Rust/WASM-owned 2D simulation state.
- [ ] #2 docs/visual-language.md describes the current 2D sprite presentation model without referring to Three.js meshes, 3D actor yaw, lighting, or cast shadows as canonical runtime requirements.
- [ ] #3 docs/setup.md, AGENTS.md, and any other active canonical docs that name the renderer are consistent with the PixiJS v8 2D direction and do not preserve Three.js fallback language.
- [ ] #4 The docs state that new or replaced sprites, mockups, sprite sheets, and runtime visual source art for this pivot are generated with Codex image generation/imagegen and verified by the task that creates or integrates them.
- [ ] #5 The renderer pivot docs do not treat touchscreen controls or nipplejs as part of the PixiJS renderer migration scope.
- [ ] #6 Canonical visual docs state that in-game player information belongs above player sprites and that persistent global HUD chrome stays minimal for hundreds of online players and up to 16 local players.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read current docs/stack.md, docs/visual-language.md, docs/setup.md, docs/simulation.md, AGENTS.md, and package metadata for renderer references.
2. Rewrite active canonical docs so PixiJS v8 owns the game scene, Rust/WASM owns gameplay authority, Vue/Tailwind owns app/HUD UI, and Three.js is not preserved as a supported gameplay renderer.
3. Add the imagegen asset-source rule to the appropriate canonical docs without exposing implementation details to player-facing copy.
4. Keep touchscreen/nipplejs work out of the renderer pivot docs except where a separate cross-reference is genuinely necessary.
5. Run focused searches and the project validation required by DoD.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Supervisor spawned a dedicated worker for this task. Worker owns docs/stack.md, docs/visual-language.md, docs/setup.md, docs/simulation.md, AGENTS.md, and focused tests/search validation for TASK-85.1. Worker must not commit.

Worker A context brief: L2 documentation architecture update. Reviewed AGENTS.md, AGENT-SPAWN-NOTES.md, TASK-85.1, docs/design/pixi-2d-pivot/README.md, docs/stack.md, docs/visual-language.md, docs/setup.md, docs/simulation.md, docs/gameplay.md, docs/protocol.md, package.json, and renderer-related tests. Closest pattern is the current canonical docs structure: docs/stack.md owns stack boundaries, docs/visual-language.md owns art/HUD/asset workflow, docs/setup.md owns selected toolchain/runtime versions, and docs/simulation.md owns authority boundary. Main risk: package/runtime code still references Three.js, but TASK-85.1 scope is docs-only, so docs must become canonical without package/runtime changes.

First worker spawn was stopped before an approved implementation plan. Any pre-plan implementation edits were not accepted; supervisor stashed implementation file changes under `aborted-preplan-subagent-implementation-edits` and reset this task for plan-first execution. Future worker must return a plan for supervisor approval before editing.

Restarting TASK-85.1 with a plan-first worker. Worker is instructed to inspect and return an implementation plan only; no file edits or Backlog edits are approved until supervisor reviews and records the plan.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
- [ ] #6 Focused repository searches confirm active canonical docs no longer describe Three.js as the gameplay renderer, excluding historical Backlog records.
- [ ] #7 Whitespace/diff check passes or limitation documented.
- [ ] #8 Focused documentation review confirms active docs do not describe large persistent in-game player rosters or dashboard HUDs as the canonical play view.
<!-- DOD:END -->
