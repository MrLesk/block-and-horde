---
id: TASK-17
title: Add multi-client validation harness
status: To Do
assignee: []
created_date: '2026-04-24 20:06'
updated_date: '2026-04-24 20:24'
labels:
  - testing
  - networking
  - browser
milestone: MVP foundation
dependencies:
  - TASK-10
  - TASK-11
  - TASK-12
  - TASK-13
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 16000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create a repeatable way to validate the website with multiple browser clients connected to the same room. The harness should make regressions in lobby state, WebRTC setup, host/guest behavior, and basic cooperative gameplay easier to catch before manual LAN or online testing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A test or script can launch at least one host browser context and one guest browser context against the local app.
- [ ] #2 The harness verifies room creation, invite join, signaling connection, WebRTC DataChannel establishment, and transition into a match where practical in local automation.
- [ ] #3 The harness can distinguish failures in app routing, signaling, peer connection setup, and gameplay startup.
- [ ] #4 The validation setup documents any browser, certificate, network, Cloudflare, STUN, or TURN limitations that prevent full automation.
- [ ] #5 The harness integrates with the repo's validation scripts where appropriate without making routine unit tests excessively slow.
- [ ] #6 Manual LAN and online smoke-test steps are documented for cases that cannot be reliably automated.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
