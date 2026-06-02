---
id: TASK-106.2
title: Mount a Bevy browser renderer proof in the game shell
status: To Do
assignee: []
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:01'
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
- [ ] #1 A Bevy browser renderer bootstrap can mount inside the existing Nuxt client-only game shell lifecycle with deterministic start, resize, focus/blur, and destroy behavior.
- [ ] #2 The Bevy renderer proof can load or reference committed PNG game assets from /assets/game/v1 without duplicating asset ownership outside the manifest/source attribution model.
- [ ] #3 The proof renders a nonblank canvas in automated browser smoke or equivalent test evidence, with no gameplay authority moved into Cloudflare or TypeScript UI state.
- [ ] #4 The existing Bevy gameplay authority and Lightyear room code remain intact; this slice is presentation bootstrap only.
- [ ] #5 Tests or smoke evidence cover mount/destroy lifecycle and nonblank rendering, and docs note the new renderer bootstrap status.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
