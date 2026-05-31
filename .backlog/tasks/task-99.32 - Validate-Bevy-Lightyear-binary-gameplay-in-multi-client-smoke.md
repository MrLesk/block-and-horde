---
id: TASK-99.32
title: Validate Bevy Lightyear binary gameplay in multi-client smoke
status: Done
assignee:
  - Codex
created_date: '2026-05-31 19:46'
updated_date: '2026-05-31 19:50'
labels: []
dependencies: []
documentation:
  - docs/setup.md
  - docs/bevy-lightyear-runtime.md
  - docs/protocol.md
modified_files:
  - scripts/multi-client-smoke.mjs
  - docs/setup.md
  - >-
    .backlog/tasks/task-99.32 -
    Validate-Bevy-Lightyear-binary-gameplay-in-multi-client-smoke.md
parent_task_id: TASK-99
priority: high
ordinal: 99000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The migrated browser room path should be validated by the opt-in multi-client harness, not only by fake DataChannel unit tests. Extend the harness so a host/guest browser run proves the running arena is using binary Bevy Lightyear state traffic, not JSON host snapshots, and that both game loops continue after match start.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The multi-client harness instruments browser DataChannel sends before app navigation and can summarize state/control channel traffic by label, payload kind, byte count, and decoded JSON message type when applicable.
- [x] #2 After host and guest reach the running arena, the harness waits for binary `bh-state-v1` traffic and fails if JSON `host.snapshot` messages are sent on the state channel.
- [x] #3 The harness verifies host and guest render loops continue after match start so a pass covers more than route transition text.
- [x] #4 Failure diagnostics include the collected smoke instrumentation summary for routing, signaling, peer-connection, and gameplay-startup failures.
- [x] #5 Setup docs describe that multi-client validation now checks Bevy Lightyear binary gameplay traffic and running render loops.
- [x] #6 Local validation covers script syntax/help plus the relevant app validation commands; any environment limitation for a full browser pass is documented in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Move the harness page bootstrap from one-off `Runtime.evaluate` state into `Page.addScriptToEvaluateOnNewDocument` so error, render-frame, and DataChannel instrumentation is installed before app code runs on host and guest routes.
2. Instrument `RTCPeerConnection.createDataChannel` and remote `datachannel` events to wrap DataChannel sends, recording label, payload kind, byte length, and decoded JSON message type when payloads are strings.
3. Add page helpers that summarize smoke instrumentation and include it in diagnostics.
4. Extend the room flow after both clients reach Wave 1: wait for host binary `bh-state-v1` sends, assert no JSON `host.snapshot` sends on that state channel, then wait for host and guest render-frame counters to keep advancing.
5. Update `docs/setup.md` to describe the stronger Bevy Lightyear binary gameplay and render-loop smoke checks.
6. Validate with script syntax/help, focused tests touching multiplayer/runtime behavior if needed, then the standard lint/typecheck/test/format gates before finalizing and committing TASK-99.32.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validation completed:
- `node --check scripts/multi-client-smoke.mjs`
- `bun scripts/multi-client-smoke.mjs --help`
- `bun run lint`
- `bun run typecheck`
- `bun run check:game-bevy`
- `bun run test`
- `bun run format:check`
- `bun run validate:multi-client -- --timeout 60000`

A direct `--url http://127.0.0.1:8787` smoke attempt failed at HTTP reachability because no app was listening on that URL; the self-contained harness run started `bun run dev` and passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Extended the multi-client smoke harness to install browser instrumentation before navigation, summarize DataChannel send/receive traffic by label and payload shape, assert binary Bevy Lightyear `bh-state-v1` traffic after match start, fail on JSON `host.snapshot` state-channel sends, and verify both host and guest render loops keep advancing. Updated setup docs and script help to describe the stronger binary gameplay and render-loop checks. Full local validation passed, including the self-contained multi-client browser smoke.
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
