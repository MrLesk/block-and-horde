---
id: TASK-3
title: Document final development and deployment operations
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:24'
labels:
  - docs
  - operations
  - cloudflare
milestone: MVP foundation
dependencies:
  - TASK-2
  - TASK-13
  - TASK-16
  - TASK-17
documentation:
  - AGENTS.md
  - docs/stack.md
priority: medium
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Complete the operator and contributor documentation once the application, signaling, TURN configuration, deployment configuration, and validation harness exist. The root README should speak to people evaluating, cloning, configuring, and deploying Block & Horde on their own Cloudflare account. DEVELOPMENT.md should cover contributor setup and validation. Keep canonical product and architecture rules in docs/, not duplicated into setup docs.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The root README describes what Block & Horde is and how an operator or self-hoster deploys it to Cloudflare Workers.
- [ ] #2 The root README links to canonical product and stack documentation instead of duplicating product rules.
- [ ] #3 DEVELOPMENT.md describes local setup, required tooling, local commands, validation commands, and the expected Backlog task workflow for contributors.
- [ ] #4 Cloudflare Workers, Durable Objects, WebSocket signaling, and Cloudflare Realtime TURN configuration requirements are documented at the level needed to deploy and operate the app.
- [ ] #5 The documentation distinguishes the Nuxt Worker app from Cloudflare Realtime TURN and does not imply that TURN is self-hosted inside Workers.
- [ ] #6 All documented commands are verified or explicitly marked with the reason verification could not be completed.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
