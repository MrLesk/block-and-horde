---
id: TASK-3
title: Document final development and deployment operations
status: Done
assignee:
  - Worker TASK-3
created_date: '2026-04-24 20:04'
updated_date: '2026-04-25 12:11'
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
- [x] #1 The root README describes what Block & Horde is and how an operator or self-hoster deploys it to Cloudflare Workers.
- [x] #2 The root README links to canonical product and stack documentation instead of duplicating product rules.
- [x] #3 DEVELOPMENT.md describes local setup, required tooling, local commands, validation commands, and the expected Backlog task workflow for contributors.
- [x] #4 Cloudflare Workers, Durable Objects, WebSocket signaling, and Cloudflare Realtime TURN configuration requirements are documented at the level needed to deploy and operate the app.
- [x] #5 The documentation distinguishes the Nuxt Worker app from Cloudflare Realtime TURN and does not imply that TURN is self-hosted inside Workers.
- [x] #6 All documented commands are verified or explicitly marked with the reason verification could not be completed.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep `README.md` operator/self-hoster facing: concise game summary, required Cloudflare services, Worker deployment flow, Realtime TURN secret setup, local verification limits, and links to canonical docs.
2. Add `DEVELOPMENT.md` for contributors: required tooling, setup/local commands, validation commands, Backlog task workflow, concurrency expectations, and strict no-fallback/no-backward-compatibility policy.
3. Update `docs/setup.md` only where needed to remove TASK-3 handoff language and keep Cloudflare Workers, Durable Objects, WebSocket signaling, and Cloudflare Realtime TURN deployment details accurate without duplicating product rules into README.
4. Verify documented local command shapes and required validations. Mark Cloudflare-account/secrets/deploy-only steps as not fully locally verifiable while keeping the command shape checked against scripts/package config.
5. Finalize TASK-3 through Backlog MCP: check acceptance criteria and DoD, record final summary, and mark Done without committing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started TASK-3 as Worker TASK-3. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution/finalization guidance, and context-hunter instructions before editing.

Context-hunter L1 micro-brief: closest analog is existing `docs/setup.md` for deployment commands and `AGENTS.md` for contributor workflow policy. Main risk is over-duplicating canonical product rules or implying Cloudflare Realtime TURN is hosted by the Worker; edits will keep README high-level and setup docs operational.

Completed documentation edits in `README.md`, `DEVELOPMENT.md`, and `docs/setup.md`. Verified local command paths: `pnpm install`; `pnpm dev` started and was stopped cleanly; `pnpm validate:multi-client -- --help`; `pnpm exec wrangler secret put --cwd .output --help`; `pnpm exec wrangler deploy --help`; required validations `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm validate:cloudflare`, `pnpm smoke:worker`, and `git diff --check` all passed. `pnpm deploy:cloudflare`, Worker secret writes, and real Cloudflare Realtime TURN relay behavior were not fully executed because they require authenticated Cloudflare account access and real TURN credentials; docs now state that boundary.

Additional documented command check after finalization: exact `pnpm preview:cloudflare` built the Worker, started Wrangler local server, reached `Ready on http://localhost:8787`, and was stopped cleanly with Wrangler's `x` exit command.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Updated the final operations documentation split for Block & Horde.

Changes:
- Reworked `README.md` as an operator/self-hoster entry point with Cloudflare service requirements, Worker deployment commands, Realtime TURN secret setup, deployment boundaries, and canonical doc links.
- Added `DEVELOPMENT.md` for contributors with tooling, local commands, validation commands, Backlog task workflow, concurrency expectations, and the repo's no-fallback/no-backward-compatibility policy.
- Updated `docs/setup.md` with deployment prerequisites, clear Workers vs Durable Objects vs Cloudflare Realtime TURN responsibilities, and explicit local verification boundaries for commands that need Cloudflare account access.

Verification:
- `pnpm install`
- `pnpm dev` started successfully and was stopped cleanly
- `pnpm validate:multi-client -- --help`
- `pnpm exec wrangler secret put --cwd .output --help`
- `pnpm exec wrangler deploy --help`
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test`
- `pnpm validate:cloudflare`
- `pnpm smoke:worker`
- `git diff --check`

Cloudflare deploy, Worker secret writes, and real TURN relay behavior were not fully executed because they require authenticated Cloudflare account access and real TURN credentials; the command shapes and dry-run/local paths were verified.

Additional command check: exact `pnpm preview:cloudflare` built the Worker, reached Wrangler local server readiness at `http://localhost:8787`, and was stopped cleanly with Wrangler's `x` exit command.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
