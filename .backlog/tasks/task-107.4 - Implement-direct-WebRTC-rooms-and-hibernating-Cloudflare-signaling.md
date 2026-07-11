---
id: TASK-107.4
title: Implement direct WebRTC rooms and hibernating Cloudflare signaling
status: In Progress
assignee: []
created_date: '2026-07-10 22:50'
updated_date: '2026-07-11 13:07'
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
- [ ] #1 Host and guests exchange control plus binary gameplay traffic over the exact canonical channels and no gameplay traffic reaches signaling
- [ ] #2 Unsupported direct connections fail within the canonical deadline and retry with fresh signaling and peer state
- [ ] #3 Durable Object tests cover hibernation, structural persistence, recovery, promotion, cleanup, size limits, and rates
- [ ] #4 Normal pages and assets are served without Worker invocation while only the signaling API runs Worker code
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Deliver online rooms in four validated slices: hibernating Cloudflare signaling, strict STUN-only peer connections, host-authored gameplay transport and room UX, then real-browser and synthetic scale validation.
<!-- SECTION:PLAN:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
