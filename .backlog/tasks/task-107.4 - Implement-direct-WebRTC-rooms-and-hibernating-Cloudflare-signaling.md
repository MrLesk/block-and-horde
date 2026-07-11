---
id: TASK-107.4
title: Implement direct WebRTC rooms and hibernating Cloudflare signaling
status: Done
assignee: []
created_date: '2026-07-10 22:50'
updated_date: '2026-07-11 16:50'
labels: []
dependencies: []
parent_task_id: TASK-107
ordinal: 133000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement one host RTCPeerConnection per guest with the canonical control and state DataChannels, Lightyear raw-link gameplay packets, STUN-only connection setup, and the canonical connection deadline. Implement a SQLite Durable Object per room using WebSocket hibernation, structural-only persistence, validation, rate limits, host recovery, promotion, cleanup, and static route bypass.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Host and guests exchange control plus binary gameplay traffic over the exact canonical channels and no gameplay traffic reaches signaling
- [x] #2 Unsupported direct connections fail within the canonical deadline and retry with fresh signaling and peer state
- [x] #3 Durable Object tests cover hibernation, structural persistence, recovery, promotion, cleanup, size limits, and rates
- [x] #4 Normal pages and assets are served without Worker invocation while only the signaling API runs Worker code
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Deliver online rooms in four validated slices: hibernating Cloudflare signaling, strict STUN-only peer connections, host-authored gameplay transport and room UX, then real-browser and synthetic scale validation.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Completion audit added the previously weak direct evidence: guest prediction, DataChannel health pings, exact post-description deadline confirmation, real browser STUN discovery, state impairment, failure cleanup, and fresh retry. Full validation passes.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed exact direct WebRTC rooms and hibernating signaling: binary host-authored Lightyear gameplay, session-ordered reliable control and health traffic, bounded guest presentation prediction, confirmed connection deadlines, canonical failure/retry, static-first Cloudflare delivery, and structural-only SQLite Durable Object coordination. All focused and full validation gates pass.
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
