---
id: TASK-107.4.3
title: Connect host authority gameplay to online room UX
status: Done
assignee: []
created_date: '2026-07-11 13:07'
updated_date: '2026-07-11 16:50'
labels: []
dependencies: []
parent_task_id: TASK-107.4
ordinal: 146000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Wire host and guest lobby flows to direct peer connections, carry binary Lightyear input/snapshot packets plus reliable lifecycle/events, and make the host browser run the canonical authority for online fighters without changing local simulation ownership.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host and guests enter a direct match where guests send only authorized input and receive host-authored snapshots/events
- [x] #2 Pause, results, same-room restart, guest leave, lobby host promotion, and running host loss follow the canonical room lifecycle
- [x] #3 No gameplay packet reaches the Worker, Durable Object, JSON control channel, or a parallel TypeScript simulation
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep host authority and binary Lightyear state as the only gameplay path. 2. Add bounded presentation-only guest movement, aim, and fire-edge prediction reconciled by host input acknowledgements. 3. Centralize reliable-control sequencing in the room session and carry health pings only on the direct control DataChannel. 4. Verify lifecycle, prediction boundaries, strict ordering, and no Cloudflare gameplay traffic.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completion audit will add presentation-only guest prediction for owned movement and immediate weapon feedback, plus centralized reliable-control sequencing so DataChannel health pings cannot conflict with lifecycle messages.

Implemented bounded guest presentation prediction, session-owned control sequencing, 15-second DataChannel pings with a 45-second inactivity timeout, and an exact signal.ready confirmation so the 20-second setup deadline begins only after both remote descriptions are applied. Full validation passes with 114 Rust, 43 application, and 10 Durable Object tests plus real browser smokes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed direct host-authority gameplay with bounded guest-only presentation prediction and acknowledgement reconciliation. Centralized all reliable control sequencing in the room session, added lightweight DataChannel health checks, and added transient connection-ready signaling without storing or relaying gameplay. Verified lifecycle ordering, failure handling, and authority boundaries through unit, Durable Object, and Chromium coverage.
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
