---
id: TASK-107.4.4
title: Validate direct rooms scale and Cloudflare cost boundaries
status: Done
assignee: []
created_date: '2026-07-11 13:07'
updated_date: '2026-07-11 15:42'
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

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added an eight-client real Chromium room smoke and a one-hundred-fighter synthetic raw-link transport test without introducing any admission cap. Added explicit dropped/reordered-state coverage, transient input-backpressure handling, signaling rejection of gameplay-shaped traffic, hibernation/no-active-loop assertions, static Worker-bypass checks, and generated package enforcement for Workers Free asset limits. Updated operator and architecture docs with current official Cloudflare Free boundaries. Full validation passes: 113 Rust tests, 37 application tests, 10 Durable Object tests, presentation smoke, Worker smoke, two-client lifecycle smoke, eight-client scale smoke, Cloudflare dry-run, formatting, and diff checks.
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
