---
id: TASK-85.1
title: Canonicalize the PixiJS 2D renderer stack
status: Done
assignee:
  - Codex
created_date: '2026-05-12 19:24'
updated_date: '2026-05-12 21:36'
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
  - AGENTS.md
  - docs/stack.md
  - docs/visual-language.md
  - docs/setup.md
  - docs/simulation.md
  - docs/design/pixi-2d-pivot/README.md
  - docs/gameplay.md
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
- [x] #1 docs/stack.md identifies PixiJS v8 as the game scene renderer and describes 2D sprite rendering over Rust/WASM-owned 2D simulation state.
- [x] #2 docs/visual-language.md describes the current 2D sprite presentation model without referring to Three.js meshes, 3D actor yaw, lighting, or cast shadows as canonical runtime requirements.
- [x] #3 docs/setup.md, AGENTS.md, and any other active canonical docs that name the renderer are consistent with the PixiJS v8 2D direction and do not preserve Three.js fallback language.
- [x] #4 The docs state that new or replaced sprites, mockups, sprite sheets, and runtime visual source art for this pivot are generated with Codex image generation/imagegen and verified by the task that creates or integrates them.
- [x] #5 The renderer pivot docs do not treat touchscreen controls or nipplejs as part of the PixiJS renderer migration scope.
- [x] #6 Canonical visual docs state that in-game player information belongs above player sprites and that persistent global HUD chrome stays minimal for hundreds of online players and up to 16 local players.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update docs/stack.md so PixiJS v8 is the canonical game scene renderer over Rust/WASM-owned 2D simulation snapshots/events, with sprites, sprite sheets, batching, culling, particles, camera polish, and screen/world-space effects owned by presentation only.
2. Update docs/visual-language.md to describe the current 2D sprite presentation model, overhead player info, minimal active-play HUD, local P1-P16 same-computer fighters, scalable online players, and imagegen-generated/reviewed pivot visual assets.
3. Update docs/setup.md so the selected renderer row and setup wording name PixiJS v8 instead of Three.js, without changing package.json or bun.lock.
4. Update docs/simulation.md to remove Three.js-specific boundary language and refer to renderers/PixiJS display objects/presentation effects without changing simulation authority rules.
5. Review AGENTS.md and other active canonical docs for renderer references; only edit if focused searches find stale Three.js fallback or renderer wording.
6. Keep docs/design/pixi-2d-pivot/README.md aligned with the task mapping. `nipplejs` may remain there only as TASK-86 touchscreen-control scope and must not be described as part of the PixiJS renderer migration.
7. Run focused renderer/HUD/imagegen searches plus lint, typecheck, unit tests, and whitespace validation. Report the intentional package/runtime drift as owned by TASK-85.3 rather than fixing it in this docs-only task.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Supervisor spawned a dedicated worker for this task. Worker owns docs/stack.md, docs/visual-language.md, docs/setup.md, docs/simulation.md, AGENTS.md, and focused tests/search validation for TASK-85.1. Worker must not commit.

Worker A context brief: L2 documentation architecture update. Reviewed AGENTS.md, AGENT-SPAWN-NOTES.md, TASK-85.1, docs/design/pixi-2d-pivot/README.md, docs/stack.md, docs/visual-language.md, docs/setup.md, docs/simulation.md, docs/gameplay.md, docs/protocol.md, package.json, and renderer-related tests. Closest pattern is the current canonical docs structure: docs/stack.md owns stack boundaries, docs/visual-language.md owns art/HUD/asset workflow, docs/setup.md owns selected toolchain/runtime versions, and docs/simulation.md owns authority boundary. Main risk: package/runtime code still references Three.js, but TASK-85.1 scope is docs-only, so docs must become canonical without package/runtime changes.

First worker spawn was stopped before an approved implementation plan. Any pre-plan implementation edits were not accepted; supervisor stashed implementation file changes under `aborted-preplan-subagent-implementation-edits` and reset this task for plan-first execution. Future worker must return a plan for supervisor approval before editing.

Restarting TASK-85.1 with a plan-first worker. Worker is instructed to inspect and return an implementation plan only; no file edits or Backlog edits are approved until supervisor reviews and records the plan.

Supervisor approved Hypatia's implementation plan with one correction: do not remove `nipplejs` from docs/design/pixi-2d-pivot/README.md if it appears only as TASK-86 touchscreen-control scope; keep it out of renderer migration scope. Implementation is now authorized for TASK-85.1.

Supervisor review found one required correction after worker finalization: docs/visual-language.md still says online host lobbies use one player roster for host-local and online players, which conflicts with the current canonical UI requirement that local P1-P16 same-computer seats remain distinct from remote online players in the same lobby. Reopened for worker correction before accepting finalization.

Supervisor review found one wording correction after initial finalization: docs/visual-language.md must keep local P1-P16 same-computer slots distinct from the remote online roster instead of saying host-local and online players share one roster. Reopening TASK-85.1 for this docs-only correction.

Correction implemented: docs/visual-language.md now describes P1-P16 same-computer local slots as distinct from a separate scalable remote online roster. Matching active canonical wording in docs/gameplay.md was also aligned so no active doc preserves the combined one-roster model. Focused docs searches and git diff --check passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Canonicalized the docs-only PixiJS v8 renderer pivot. docs/stack.md names PixiJS v8 as the 2D game scene renderer over Rust/WASM-owned simulation snapshots/events, with sprites, sprite sheets, batching, culling, particles, and presentation-only renderer state. docs/visual-language.md describes the 2D sprite presentation model, overhead player information, minimal active-play HUD chrome, P1-P16 same-computer local fighter semantics, a distinct scalable remote online roster, and the Codex image generation/imagegen rule for new or replaced pivot sprites, mockups, sprite sheets, and runtime visual source art. docs/gameplay.md was also aligned to keep local P1-P16 slots distinct from remote online players in the same lobby. docs/setup.md, docs/simulation.md, AGENTS.md, and docs/design/pixi-2d-pivot/README.md were aligned without runtime/package changes; nipplejs remains only as TASK-86 touchscreen-control scope. Initial validation passed: bun run lint, bun run typecheck, bun run test, git diff --check, and focused renderer searches. Correction validation passed: focused docs searches confirmed no combined one-roster wording remains, local/remote roster language is present, no active docs describe Three.js as the gameplay renderer, no stale 3D yaw/mesh/lighting/cast-shadow renderer requirements remain, lobby ready/not-ready state remains prohibited, active-play dashboard/large-roster HUD language remains prohibited, and git diff --check passed. Remaining intentional drift: package/runtime code still references Three.js until TASK-85.3 replaces the runtime renderer.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
- [x] #6 Focused repository searches confirm active canonical docs no longer describe Three.js as the gameplay renderer, excluding historical Backlog records.
- [x] #7 Whitespace/diff check passes or limitation documented.
- [x] #8 Focused documentation review confirms active docs do not describe large persistent in-game player rosters or dashboard HUDs as the canonical play view.
<!-- DOD:END -->
