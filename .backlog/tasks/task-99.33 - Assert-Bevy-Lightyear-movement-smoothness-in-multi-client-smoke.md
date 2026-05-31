---
id: TASK-99.33
title: Assert Bevy Lightyear movement smoothness in multi-client smoke
status: Done
assignee:
  - Codex
created_date: '2026-05-31 19:52'
updated_date: '2026-05-31 20:00'
labels: []
dependencies: []
documentation:
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - scripts/multi-client-smoke.mjs
  - app/game/rendering/pixi-renderer.ts
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
  - >-
    .backlog/tasks/task-99.33 -
    Assert-Bevy-Lightyear-movement-smoothness-in-multi-client-smoke.md
parent_task_id: TASK-99
priority: high
ordinal: 100000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The parent migration is only credible if the browser harness proves the running Bevy Lightyear room stays responsive during sustained guest input, not only that binary packets and render loops exist. Extend the opt-in multi-client smoke path so it drives guest movement and firing after match start and records enough browser-side evidence to catch the lag/stall failure mode the migration is meant to remove.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 After host and guest reach the running arena, the multi-client harness drives sustained guest movement and firing for a bounded interval without relying on manual browser input.
- [x] #2 The harness samples host and guest render-frame cadence during the exercise and fails if either client stops advancing frames or exceeds a documented smoothness threshold for local smoke validation.
- [x] #3 The harness observes the guest-controlled fighter moving on the guest render surface or renderer-facing snapshot during sustained input, and fails if the guest remains effectively stationary while input is being sent.
- [x] #4 The harness confirms Bevy Lightyear binary state traffic continues during the exercise and still rejects JSON `host.snapshot` gameplay state on the Bevy state channel.
- [x] #5 Failure diagnostics include the movement-smoothness sample summary alongside the existing DataChannel and render-loop instrumentation.
- [x] #6 Setup or runtime docs describe that the multi-client validation now includes sustained guest movement/firing smoothness evidence.
- [x] #7 Local validation covers script syntax/help, focused runtime or harness tests where practical, the standard app validation commands, and the self-contained multi-client smoke path.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a smoke-only render-frame hook in `GameSceneRenderer.renderSnapshot` that records compact frame samples when the browser harness installs `window.__blockAndHordeSmokeRenderFrame`; production behavior remains unchanged when the hook is absent.
2. Extend `scripts/multi-client-smoke.mjs` instrumentation to store render-frame samples with timestamps, focused/local player ids, player positions, projectile count, and entity counts.
3. Add a sustained gameplay exercise after Wave 1 that dispatches guest movement plus fire for a bounded interval, then asserts host and guest frame cadence, continued binary `bh-state-v1` traffic, no JSON `host.snapshot`, and visible movement of the guest-controlled fighter in render samples.
4. Include the smoothness summary in page diagnostics and script success output.
5. Update `docs/setup.md` and `docs/bevy-lightyear-runtime.md` to describe sustained guest movement/firing validation.
6. Validate with script syntax/help, targeted runtime/harness tests if relevant, full lint/typecheck/Bevy check/test/format gates, and the self-contained multi-client smoke run before finalizing TASK-99.33.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation completed:
- `node --check scripts/multi-client-smoke.mjs`
- `bun scripts/multi-client-smoke.mjs --help`
- `bun run validate:multi-client -- --timeout 70000`
- `bun run lint`
- `bun run typecheck`
- `bun run check:game-bevy`
- `bun run test`
- `bun run format:check`

During implementation, the first browser smoke run correctly failed the new smoothness gate because the harness drove the guest toward the right wall and retried the bounded sample until timeout. The final harness drives the guest left from the online spawn, dispatches pointer events directly to the window input layer, and evaluates the bounded sample immediately after the exercise.

Final validation was rerun after compacting failure diagnostics; the full script syntax/help, lint, typecheck, Bevy check, unit test, format, and self-contained multi-client smoke gates still pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added browser-level smoothness evidence to the multi-client Bevy Lightyear smoke path. The renderer now exposes an inert smoke-only frame hook that records compact render samples when the harness installs it. The harness now drives sustained guest movement and firing after Wave 1, verifies render-frame cadence, confirms the guest-controlled fighter visibly moves, checks binary `bh-state-v1` traffic continues, and still rejects JSON `host.snapshot` gameplay state on the Bevy state channel. Failure diagnostics now include a compact movement-smoothness summary without dumping the full render sample window. Updated setup/runtime docs with the local smoke thresholds and validation behavior. Full local validation passed, including the self-contained two-client browser smoke.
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
