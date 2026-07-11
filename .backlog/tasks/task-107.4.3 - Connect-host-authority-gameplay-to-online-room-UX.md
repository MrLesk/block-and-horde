---
id: TASK-107.4.3
title: Connect host authority gameplay to online room UX
status: Done
assignee: []
created_date: '2026-07-11 13:07'
updated_date: '2026-07-11 15:28'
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
Expose the strict Rust binary codecs to the browser, add one persistent online-room controller across lobby and arena routes, run the existing match authority only on the host, send guest input and host snapshots only on the binary state channel, send lifecycle/events only on the reliable control channel, and cover lobby, pause, disconnect, results, restart, and host-loss flows.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Connected the host-owned Rust authority to direct browser rooms. Guests now send authorized binary inputs through Lightyear raw links and receive host-authored binary snapshots, while reliable JSON control carries bounded gameplay events and room lifecycle. Added host/invite lobbies, online arena routing, pause/results/restart flows, unsupported-network retry, guest leave, lobby promotion, running host-loss handling, strict restart ordering, and browser smokes. Verified with the full validation suite: lint, Nuxt and Worker typechecks, 113 Rust tests, 35 application tests, 9 Durable Object tests, presentation smoke, Cloudflare dry-run and Worker smoke, real host-and-guest lifecycle smoke, Rust formatting, and clean diff checks.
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
