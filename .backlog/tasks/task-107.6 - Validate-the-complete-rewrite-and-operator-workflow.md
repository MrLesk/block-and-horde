---
id: TASK-107.6
title: Validate the complete rewrite and operator workflow
status: To Do
assignee: []
created_date: '2026-07-10 22:50'
labels: []
dependencies: []
parent_task_id: TASK-107
ordinal: 135000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Finish application, protocol, Durable Object, browser, scale, performance, Cloudflare, deployment, and operator validation. Update public self-hosting docs and contributor development docs to the final implementation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Lint, typecheck, Rust formatting, Rust tests, application tests, Cloudflare dry-run, Worker smoke, multi-client smoke, latency/loss smoke, and diff checks pass
- [ ] #2 Browser validation covers solo, sixteen local fighters, host plus guest, eight real clients, failure and retry, disconnect, pause, restart, touch, and gamepad flows
- [ ] #3 Synthetic transport supports 100 peers without adding an admission cap and static/signaling Free-plan constraints are verified
- [ ] #4 README documents self-hosting and DEVELOPMENT documents contributor setup and validation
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
