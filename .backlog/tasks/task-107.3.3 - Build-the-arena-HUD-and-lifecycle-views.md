---
id: TASK-107.3.3
title: Build the arena HUD and lifecycle views
status: Done
assignee: []
created_date: '2026-07-11 10:52'
updated_date: '2026-07-11 12:38'
labels: []
dependencies: []
parent_task_id: TASK-107.3
ordinal: 142000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the arena overlay, pause, results, restart, room-ended, unsupported-network, host lobby, and invite lobby player experiences with compact player-facing copy and responsive touch layouts.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local play exposes health, weapons, supplies, revive state, Momentum, wave, score, and time without obscuring the arena
- [x] #2 Pause, match end, restart, room-ended, and the canonical unsupported-network retry flow work
- [x] #3 Required lobby and arena views are usable on desktop and touch layouts
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented the complete local arena HUD and match lifecycle around host-authored snapshots. Local fights now pause and resume authoritatively from Escape, controller Start, touch, and browser visibility; end in results; and restart on the same authority with reset input sequences. Added compact sixteen-fighter HUD cards, pause/results overlays, honest host and invite lobby views, room-ended and canonical unsupported-network views, responsive touch layouts, and current gameplay/visual documentation.

Validation passed: lint, Nuxt typecheck, Rust check, 112 Rust tests, 21 app tests, WASM build, desktop and touch Chromium lifecycle smoke, in-app Browser desktop/narrow visual QA, Cloudflare production build/dry-run, Worker smoke, Rust formatting, and diff checks. Spec and quality reviews approved after all findings were fixed.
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
