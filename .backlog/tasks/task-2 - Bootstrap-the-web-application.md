---
id: TASK-2
title: Bootstrap the web application
status: To Do
assignee: []
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:23'
labels:
  - foundation
  - app
  - cloudflare
milestone: MVP foundation
dependencies: []
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create the initial Block & Horde web application using the canonical stack. The app should be ready for Cloudflare Workers hosting and provide the minimal project structure that later website, lobby, game, signaling, and deployment tasks can build on. Existing starter-template code is not authoritative; docs/ and AGENTS.md are the source of truth.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 A Nuxt 4 application with Vue 3, TypeScript, and Tailwind CSS 4 is present in the repo with selected package versions pinned in the lockfile.
- [ ] #2 The application is configured to build for Cloudflare Workers hosting.
- [ ] #3 The project includes package scripts for local development, linting, typechecking, tests, and Cloudflare-targeted build validation.
- [ ] #4 The app has a minimal route structure suitable for a public entry page and a future client-only game route.
- [ ] #5 Validation commands required by AGENTS.md can run locally and their current results are documented in the task notes or final summary.
- [ ] #6 No gameplay simulation, WebRTC session logic, or Durable Object room logic is introduced in this bootstrap task.
- [ ] #7 The selected Nuxt, Vue, Tailwind, PixiJS, Rapier, and Cloudflare package versions are documented in the relevant setup or stack documentation.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
