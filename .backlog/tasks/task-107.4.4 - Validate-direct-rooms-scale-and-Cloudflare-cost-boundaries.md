---
id: TASK-107.4.4
title: Validate direct rooms scale and Cloudflare cost boundaries
status: Done
assignee: []
created_date: '2026-07-11 13:07'
updated_date: '2026-07-11 16:50'
labels: []
dependencies: []
parent_task_id: TASK-107.4
ordinal: 147000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Harden the completed online room stack with multi-client, impairment, failure, retry, hibernation, static-bypass, payload, and synthetic transport validation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Eight real browser clients and one hundred synthetic transport peers pass without adding a protocol admission cap
- [x] #2 LAN/STUN direct connectivity, latency/loss behavior, unsupported-network failure, fresh retry, disconnect, pause, restart, touch, and gamepad paths are covered
- [x] #3 Cloudflare validation proves static requests bypass Worker execution, idle rooms perform no active-loop work, signaling receives no gameplay traffic, and artifacts fit Free-plan limits
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Strengthen browser transport proof for STUN discovery, delayed and dropped state, unsupported direct setup, and same-room retry. 2. Retain eight-real-client and 100-peer synthetic coverage without admission caps. 3. Run the complete Cloudflare static, hibernation, artifact, and cost-boundary gates.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Browser proof currently covers direct LAN rooms and lifecycle, while failure/retry and impairment are partly unit-only. Strengthen the real-browser smoke to prove server-reflexive STUN candidates, failed direct admission cleanup with fresh retry, and continued play under delayed/dropped state packets.

Expanded the Chromium smoke to obtain a real server-reflexive candidate from Cloudflare STUN, delay and drop bh-state-v1 packets during live guest movement, force direct setup failure, verify pending membership cleanup, and retry the same room with a fresh RTCPeerConnection. The eight-client and 100-peer gates remain green.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Validated the direct room stack under real browser STUN discovery, binary state delay/loss/reordering, direct setup failure, membership cleanup, and fresh same-room retry. Eight Chromium clients, 100 synthetic peers, static Worker bypass, hibernating signaling, artifact limits, and Cloudflare dry-run all pass.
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
