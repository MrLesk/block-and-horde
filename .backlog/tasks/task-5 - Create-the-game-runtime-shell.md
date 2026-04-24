---
id: TASK-5
title: Create the game runtime shell
status: Done
assignee:
  - Worker TASK-5
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 21:04'
labels:
  - game
  - runtime
  - frontend
milestone: MVP foundation
dependencies:
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the browser game runtime boundary inside the Nuxt app. This task owns the client-only game route and runtime mount that later simulation, rendering, input, physics, and networking tasks plug into while keeping game state separate from UI state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A client-only game route exists and can mount and unmount the game runtime cleanly.
- [x] #2 The runtime has explicit lifecycle handling for start, stop, resize, focus or blur, and cleanup.
- [x] #3 The runtime separates browser or UI shell state from game simulation state.
- [x] #4 Keyboard input is captured through a runtime-owned input layer without hard-coding product-specific combat behavior beyond placeholder movement intent.
- [x] #5 A minimal placeholder scene renders in the game route so mounting, resizing, and teardown can be verified visually.
- [x] #6 Unit or integration tests cover lifecycle behavior that can be tested without a real browser canvas.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context classification: L1 bounded runtime shell. Closest local analog is the existing client-only /game placeholder from TASK-2; tests currently use Vitest file assertions, so this task will add focused runtime unit tests without requiring a browser canvas.

Plan:
1. Replace app/pages/game.vue with a client-only mount surface that delegates to a runtime shell component and keeps the page thin.
2. Add runtime shell files under app/game/runtime and app/components/game/runtime for explicit start, stop, resize, focus/blur, keyboard input, cleanup, and a placeholder scene view.
3. Keep runtime state separate from future simulation state by modeling shell lifecycle/input/viewport separately from placeholder movement intent; do not add simulation, Pixi, Rapier, WebRTC, signaling, or Durable Object logic.
4. Add Vitest coverage for lifecycle transitions, cleanup, resize/focus hooks, and keyboard movement intent using a fake event target so tests do not need a real canvas.
5. Run lint, typecheck, tests, Cloudflare validation or full validate, and a dev/server smoke check if practical; then update acceptance criteria, DoD, notes, final summary, and set TASK-5 Done only for satisfied items.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the runtime shell within TASK-5 ownership: app/pages/game.vue now mounts a client-only GameRuntimeShell component, app/game/runtime owns lifecycle/input state, and tests cover lifecycle, resize/focus/blur cleanup, movement intent, and DOM placeholder scene coverage without a canvas renderer. Updated docs/stack.md with the current runtime-boundary rule. Validation passed with pnpm validate; dev smoke passed on port 3001 after an initial port-3000 dev retry generated Nuxt dev artifacts, with / and /game returning HTTP 200. Existing non-fatal Nuxt/Tailwind sourcemap warnings still appear during Cloudflare build and do not fail validation.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Replaced the /game placeholder with a client-only runtime shell mount and a DOM placeholder arena scene.
- Added a pure TypeScript runtime controller for start, stop, resize, focus, blur, cleanup, shell snapshots, and runtime-owned keyboard movement intent.
- Kept UI shell/input state separate from future simulation state and documented that runtime boundary in docs/stack.md.
- Added Vitest coverage for lifecycle cleanup, resize/focus/blur behavior, movement intent, ignored combat keys, and the non-canvas placeholder scene.

Validation:
- pnpm validate passed: lint, typecheck, test, Cloudflare build, and Wrangler dry-run.
- Earlier direct runs of pnpm lint, pnpm typecheck, and pnpm test also passed.
- Dev smoke passed on http://127.0.0.1:3001/: / and /game returned HTTP 200 after retrying from an initial port-3000 Nuxt dev artifact warmup issue.
- Cloudflare build continues to emit non-fatal Nuxt/Tailwind sourcemap warnings inherited from the bootstrap setup; build and dry-run exit 0.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
