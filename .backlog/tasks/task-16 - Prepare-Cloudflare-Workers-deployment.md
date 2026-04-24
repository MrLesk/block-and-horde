---
id: TASK-16
title: Prepare Cloudflare Workers deployment
status: To Do
assignee: []
created_date: '2026-04-24 20:06'
updated_date: '2026-04-24 20:24'
labels:
  - cloudflare
  - deployment
  - operations
milestone: MVP foundation
dependencies:
  - TASK-2
  - TASK-10
  - TASK-13
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 15000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the application deployable on Cloudflare Workers using the repo's canonical architecture. This task should connect the Nuxt Worker build, Durable Object signaling bindings, environment configuration, and deployment validation without introducing Cloudflare Pages or backend gameplay simulation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The repository has Cloudflare Workers deployment configuration for the Nuxt application.
- [ ] #2 Durable Object bindings and migrations required for room signaling are configured for local and deployed environments.
- [ ] #3 Environment variables and secrets required by signaling and TURN configuration are documented and validated at startup or deployment time.
- [ ] #4 A deployed or local Worker smoke test verifies the public site, lobby route, signaling endpoint, and Durable Object room creation path.
- [ ] #5 The deployment path does not use Cloudflare Pages and does not run gameplay simulation in Workers or Durable Objects.
- [ ] #6 Deployment configuration docs or notes are updated with verified commands, required Cloudflare services, and any remaining operator-doc follow-up for TASK-3.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
