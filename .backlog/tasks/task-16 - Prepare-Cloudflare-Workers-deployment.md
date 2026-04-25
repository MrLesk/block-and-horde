---
id: TASK-16
title: Prepare Cloudflare Workers deployment
status: Done
assignee:
  - Worker TASK-16
created_date: '2026-04-24 20:06'
updated_date: '2026-04-25 12:02'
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
- [x] #1 The repository has Cloudflare Workers deployment configuration for the Nuxt application.
- [x] #2 Durable Object bindings and migrations required for room signaling are configured for local and deployed environments.
- [x] #3 Environment variables and secrets required by signaling and TURN configuration are documented and validated at startup or deployment time.
- [x] #4 A deployed or local Worker smoke test verifies the public site, lobby route, signaling endpoint, and Durable Object room creation path.
- [x] #5 The deployment path does not use Cloudflare Pages and does not run gameplay simulation in Workers or Durable Objects.
- [x] #6 Deployment configuration docs or notes are updated with verified commands, required Cloudflare services, and any remaining operator-doc follow-up for TASK-3.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, docs/stack.md, docs/setup.md, TASK-2/TASK-10/TASK-13/TASK-18 records, Nuxt/Nitro Cloudflare Worker config, and current package scripts. 2. Verify the canonical Cloudflare Workers deployment shape: Nuxt Worker build, Durable Object binding/migration, signaling route, TURN env/secrets, and no Cloudflare Pages path. 3. Implement or tighten Worker deployment configuration and startup/deployment validation without moving gameplay logic into Workers/Durable Objects. 4. Add local/deployed Worker smoke coverage for public site, lobby route, signaling endpoint, and Durable Object room creation where practical. 5. Update setup/deployment docs or notes with verified commands and operator follow-up for TASK-3. 6. Run lint, typecheck, full tests, Cloudflare validation, git diff --check, and a local Worker smoke before handoff.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Supervisor assignment: worker owns TASK-16 Cloudflare Workers deployment preparation. Write scope includes Worker/Nitro/wrangler config, package scripts for deployment validation if needed, deployment/startup validation, deployment docs, smoke tests, and TASK-16 task file. Avoid TASK-17-owned multi-client harness unless a minimal Worker smoke is needed for TASK-16. Hard constraint: no Cloudflare Pages, no gameplay simulation in Workers/Durable Objects, no fallback/legacy/compatibility paths. Worker must not commit; final status must list files changed, validation run, blockers, and need help.

Worker TASK-16 started. Loaded AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution/finalization guidance, and context-hunter. Classified work as L2 because it spans Worker deployment config, Durable Object binding/migrations, docs, scripts, and validation. Existing implementation plan is accepted from supervisor assignment; proceeded with focused discovery before edits.

Context-hunter L2 brief: reviewed AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, TASK-2/TASK-10/TASK-13/TASK-18, docs/stack.md, docs/setup.md, docs/protocol.md, package scripts, Nuxt/Nitro config, generated Wrangler config, and current signaling/TURN tests. Closest existing patterns are the Nuxt `cloudflare_module` preset with custom Worker entry, strict server-side TURN validation in `server/cloudflare/signaling/turn.ts`, Durable Object room routing in `worker-entry.ts`, and focused Vitest coverage for protocol/config. Main gap was an operator-facing deployment validation/smoke path; local full room creation can only complete with real Cloudflare Realtime TURN secrets, so the smoke proves Worker routing into the Durable Object and classifies placeholder TURN rejection as an operator config outcome.

Implemented TASK-16 deployment validation pieces: added generated Wrangler config verification, a local Worker smoke script for public/lobby/signaling/room-creation routing, package scripts for deployment/smoke, bootstrap coverage for those scripts, README operator deployment docs, and docs/setup Worker deployment guidance. Preserved TASK-17's parallel `validate:multi-client` package/doc work. Targeted validation passed: `node --check scripts/validate-cloudflare-deployment.mjs`, `node --check scripts/smoke-cloudflare-worker.mjs`, and `pnpm test tests/bootstrap.test.ts tests/signaling-turn.test.ts tests/signaling-room.test.ts` (3 files / 14 tests).

Cloudflare validation and Worker smoke update: `pnpm validate:cloudflare` passed, including Nuxt Cloudflare build, generated Wrangler config verification, and Wrangler deploy dry-run. `pnpm smoke:worker` passed: it built the Worker, verified `/`, `/lobby/host`, `/api/signaling?intent=create` returns the expected non-WebSocket 426, and opened the room-creation WebSocket into the Durable Object. No real TURN secrets were present, so the smoke observed the canonical `configuration-unavailable` result after the Durable Object reached TURN credential generation.

Supervisor review fix completed: corrected TASK-16-owned Wrangler commands to subcommand-first order everywhere in package scripts, README/docs command examples, smoke script spawn args, and bootstrap test assertions. Preserved TASK-17's `validate:multi-client` package script and multi-client docs. Revalidated successfully with `node --check scripts/smoke-cloudflare-worker.mjs`, `node --check scripts/validate-cloudflare-deployment.mjs`, targeted tests, `pnpm validate:cloudflare`, `pnpm smoke:worker`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `git diff --check`, and a source scan for stale `wrangler --cwd` ordering. No commit was made.

TASK-16 finalization complete: acceptance criteria and Definition of Done are checked, final summary is recorded, status is Done, and final validation includes `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Corrected all TASK-16 Wrangler command examples and scripts to use Wrangler 4.85's working subcommand-first order: `wrangler dev --cwd .output`, `wrangler deploy --cwd .output`, `wrangler deploy --cwd .output --dry-run`, and `wrangler secret put --cwd .output <SECRET_NAME>`.
- Added Cloudflare Workers deployment scripts for generated Wrangler config verification, deployment, and local Worker smoke validation while preserving TASK-17's `validate:multi-client` script.
- Added `scripts/validate-cloudflare-deployment.mjs` to verify the generated Worker config includes the Nuxt Worker entry, static assets binding, `ROOM_SIGNALING` Durable Object binding, `v1_room_signaling` migration, Cloudflare Workers compatibility, and no Cloudflare Pages/Workers Sites config.
- Added `scripts/smoke-cloudflare-worker.mjs` to build/run the local Worker with Wrangler, verify the public site, host lobby route, signaling endpoint, and WebSocket room-creation path through the Durable Object. Without real Cloudflare Realtime TURN secrets, the smoke confirms the canonical operator configuration error after the Durable Object reaches TURN credential generation.
- Updated setup/operator docs and root README with Workers-only deployment commands, required Cloudflare services, TURN secret commands, smoke command, and TASK-3 operator-doc ownership note.
- No commit was made per worker instruction; TASK-16 is Done.

Verification:
- `rg` scan found no remaining `wrangler --cwd`, `pnpm exec wrangler --cwd`, or `npx wrangler --cwd` ordering in source files outside generated/ignored output.
- `node --check scripts/smoke-cloudflare-worker.mjs` passed.
- `node --check scripts/validate-cloudflare-deployment.mjs` passed.
- `pnpm test tests/bootstrap.test.ts tests/signaling-turn.test.ts tests/signaling-room.test.ts` passed: 3 files / 14 tests.
- `pnpm validate:cloudflare` passed with corrected `wrangler deploy --cwd .output --dry-run` ordering and existing Nuxt/Tailwind sourcemap and chunk-size warnings.
- `pnpm smoke:worker` passed with corrected `wrangler dev --cwd .output` ordering; no real TURN secrets were available, so the smoke accepted the expected `configuration-unavailable` result after Durable Object room creation routing.
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed: 18 files / 90 tests.
- `git diff --check` passed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
