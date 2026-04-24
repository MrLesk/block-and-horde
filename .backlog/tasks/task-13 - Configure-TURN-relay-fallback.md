---
id: TASK-13
title: Configure TURN relay fallback
status: To Do
assignee: []
created_date: '2026-04-24 20:05'
updated_date: '2026-04-24 20:24'
labels:
  - networking
  - cloudflare
  - turn
milestone: MVP foundation
dependencies:
  - TASK-10
  - TASK-11
  - TASK-12
  - TASK-18
references:
  - 'https://developers.cloudflare.com/realtime/turn/generate-credentials/'
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Integrate Cloudflare Realtime TURN into the room connection flow so online players behind restrictive NATs can still connect. TURN remains relay infrastructure only; it does not host game logic or replace the host-authoritative browser model.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The backend generates or provides WebRTC ICE configuration using Cloudflare Realtime TURN according to the deployed environment's configuration model.
- [ ] #2 Long-term TURN keys, TURN token IDs, and Cloudflare API tokens stay server-side and are never exposed to browser clients.
- [ ] #3 Browsers receive only short-lived ICE server credentials suitable for WebRTC peer connection configuration.
- [ ] #4 TURN credential TTL, refresh behavior using peer connection reconfiguration where needed, and expiration handling are documented and implemented.
- [ ] #5 Browser peer connections use the configured STUN and TURN servers for host and guest sessions.
- [ ] #6 The app handles missing or invalid TURN configuration as an operator or deployment configuration problem, not as a different gameplay mode.
- [ ] #7 Player-facing failures explain that the room connection could not be established without exposing unnecessary TURN or ICE details.
- [ ] #8 Operator documentation describes required Cloudflare Realtime TURN configuration and secrets.
- [ ] #9 Validation covers peer connection configuration and includes a manual test plan for restrictive-network fallback where full automation is not practical.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
