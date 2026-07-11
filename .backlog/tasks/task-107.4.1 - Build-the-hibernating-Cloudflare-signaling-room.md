---
id: TASK-107.4.1
title: Build the hibernating Cloudflare signaling room
status: Done
assignee: []
created_date: '2026-07-11 13:07'
updated_date: '2026-07-11 14:10'
labels: []
dependencies: []
modified_files:
  - >-
    .backlog/tasks/task-107.4 -
    Implement-direct-WebRTC-rooms-and-hibernating-Cloudflare-signaling.md
  - >-
    .backlog/tasks/task-107.4.1 -
    Build-the-hibernating-Cloudflare-signaling-room.md
  - DEVELOPMENT.md
  - README.md
  - bun.lock
  - docs/protocol.md
  - docs/setup.md
  - docs/stack.md
  - nuxt.config.ts
  - package.json
  - scripts/smoke-cloudflare-worker.mjs
  - scripts/smoke-game-presentation.mjs
  - scripts/validate-cloudflare-deployment.mjs
  - server/api/signaling.get.ts
  - server/cloudflare/dev/worker-entry.ts
  - server/cloudflare/env.ts
  - server/cloudflare/protocol.ts
  - server/cloudflare/signaling-room.ts
  - server/cloudflare/worker.ts
  - tests/cloudflare/env.d.ts
  - tests/cloudflare/signaling-room.test.ts
  - tests/cloudflare/tsconfig.json
  - tests/foundation.test.ts
  - tsconfig.worker.json
  - vitest.cloudflare.config.ts
  - vitest.config.ts
  - wrangler.cloudflare-test.jsonc
  - wrangler.dev.jsonc
  - wrangler.jsonc
parent_task_id: TASK-107.4
ordinal: 144000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the unavailable signaling stub with one SQLite-backed Durable Object per cryptographically random room, a static-first Worker entry, exact signaling envelopes, transient SDP/ICE relay, hibernating socket attachments, structural persistence, recovery alarms, host promotion, cleanup, and runtime-integrated tests.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Only /api/signaling invokes the Worker while Nuxt pages and generated assets use static-first delivery
- [x] #2 The Durable Object hibernates idle WebSockets and reconstructs room/socket identity from SQLite state and serialized attachments
- [x] #3 Tests prove structural-only writes, transient SDP/ICE relay, 64 KiB validation, rates, duplicate and late-join rejection, 60-second host recovery, promotion, running-host loss, alarms, and empty-room deletion
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use a project-owned module Worker and Wrangler configuration over the generated static Nuxt output, add the SQLite Durable Object binding and migration, implement strict room protocol/state, and exercise it with Cloudflare's Vitest Workers pool plus a real local Worker smoke.
<!-- SECTION:PLAN:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented a static-first Cloudflare Worker with one SQLite-backed hibernating Durable Object per room, strict transient signaling, structural-only persistence, recovery alarms, host lifecycle rules, STUN-only configuration, deployment validation, and Workers-runtime coverage. Verified lint, app and Worker typechecks, 113 Rust tests, 21 app tests, 9 Cloudflare tests, Wrangler dry-run, local Worker smoke, formatting, and diff checks.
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
