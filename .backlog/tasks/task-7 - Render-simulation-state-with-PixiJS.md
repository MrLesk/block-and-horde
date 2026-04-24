---
id: TASK-7
title: Render simulation state with PixiJS
status: Done
assignee:
  - Worker TASK-7
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 21:42'
labels:
  - game
  - rendering
  - pixi
milestone: MVP foundation
dependencies:
  - TASK-5
  - TASK-6
  - TASK-14
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Connect the game runtime to PixiJS rendering. Rendering should read from simulation state and present a polished 2D top-down arena without driving gameplay decisions. Keep the renderer replaceable enough that simulation tests remain independent of canvas/WebGL.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 PixiJS is integrated into the client-only game runtime and cleans up GPU/canvas resources on unmount.
- [x] #2 The renderer displays players, enemies, projectiles, arena objects, pickups, and effects from simulation state.
- [x] #3 Camera behavior follows the local player or host-selected view without mutating gameplay state.
- [x] #4 Render interpolation smooths host/simulation snapshots without changing authoritative state.
- [x] #5 The renderer supports responsive resizing and maintains playable framing across common desktop and mobile viewport sizes.
- [x] #6 Automated tests cover render adapter behavior where practical, and manual/browser verification steps are documented for canvas-specific behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context classification: L2 renderer/runtime integration. Closest local patterns are app/game/runtime and app/game/simulation pure modules with focused Vitest coverage in tests/game-runtime.test.ts and tests/game-simulation.test.ts. Pixi must remain client-only, while render-frame/camera/interpolation logic should stay testable without a canvas.

Plan:
1. Add app/game/rendering as the renderer boundary: pure render-frame/camera/interpolation helpers plus a PixiJS adapter that loads the first-playable asset bundle from app/game/assets/manifest.ts.
2. Integrate the Pixi adapter into app/components/game/runtime/GameRuntimeShell.vue via client-only onMounted dynamic import, seed a small simulation snapshot containing players, enemies, projectiles, arena objects, pickups, and transient render events, and cleanly destroy the Pixi app on unmount.
3. Keep gameplay authority in app/game/simulation: rendering will read SimulationSnapshot/SimulationEvent data, queue runtime movement input into the simulation, and never mutate simulation snapshots or make gameplay decisions.
4. Implement camera follow, interpolation, and responsive resize in rendering-owned code so viewport/camera state is derived from snapshots and container size only.
5. Add tests/game-rendering.test.ts plus update runtime mount tests to cover entity-to-asset mapping, camera/resize math, interpolation immutability, transient effect derivation, and the client-only Pixi integration surface without requiring browser canvas/WebGL.
6. Update canonical docs with the rendering boundary, then run pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare or pnpm validate. Record manual/browser verification notes for canvas behavior in TASK-7 before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started TASK-7. Loaded AGENTS.md, AGENT-SPAWN-NOTES.md, stack/gameplay/setup/visual-language/simulation docs, Backlog overview/execution/finalization guidance, and PixiJS/Nuxt skill guidance. Current worktree already contains unrelated TASK-8/TASK-10/setup/server changes, so TASK-7 will avoid those owned areas.

Replacement worker resumed TASK-7. Required repo docs, Backlog overview/execution guidance, PixiJS application/container/graphics/ticker guidance, current TASK-7 task file, render/runtime code, simulation types/core, asset manifest, and existing TASK-7 diff were reviewed before editing. Continuing the recorded plan; focus is to tighten event/effect mapping, resize/camera test coverage, runtime async simulation integration, and validation.

Validation completed for TASK-7: pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare all passed. validate:cloudflare emitted only existing Nuxt/Tailwind sourcemap warnings and a large chunk warning. Targeted pnpm test -- tests/game-rendering.test.ts tests/game-runtime.test.ts passed. Canvas/runtime route smoke: pnpm exec wrangler --cwd .output dev --ip 127.0.0.1 --port 8787 served /game as 200 text/html and served the game asset manifest/SVG assets as 200. Nuxt dev-server smoke via pnpm dev --host 127.0.0.1 --port 3000 is limited by Cloudflare dev emulation returning 503 Dev server is unavailable for app routes while static assets still return 200; this appears outside TASK-7 rendering scope and was not fixed here because server/signaling config is not in TASK-7 write ownership. Stale .codex TASK-7 screenshot artifacts were removed and should not be committed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented the TASK-7 PixiJS rendering boundary for the game runtime. The /game client-only runtime now awaits async createGameSimulation(), dynamically imports the Pixi renderer on mount, feeds simulation snapshots/events into renderer-owned frame code, and destroys the Pixi app/canvas resources on unmount. Added app/game/rendering pure frame helpers plus the Pixi adapter for entity-to-asset mapping, transient effects, camera follow, interpolation, viewport normalization, responsive resize, and display-object ownership without mutating simulation state.

Updated tests to cover render mapping for players, enemies, projectiles, arena objects, pickups, UI markers, effects, camera/viewport behavior, interpolation immutability, event-position effects, and the runtime mount surface without requiring WebGL. Updated docs/stack.md with the current rendering boundary and asset-manifest contract.

Validation: pnpm lint passed; pnpm typecheck passed; pnpm test passed; pnpm validate:cloudflare passed with sourcemap/chunk-size warnings only. Built Cloudflare worker preview served /game, manifest, JS, and SVG assets successfully. Direct Nuxt dev server route smoke is limited by Cloudflare dev emulation returning 503 for app routes while static assets serve; this was documented as outside TASK-7 scope. Removed stale .codex TASK-7 screenshot artifacts before handoff.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
