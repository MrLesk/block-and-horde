---
id: TASK-24
title: Make Bun dev run the local multiplayer runtime
status: Done
assignee:
  - Codex
created_date: '2026-04-25 17:10'
updated_date: '2026-04-25 17:28'
labels:
  - tooling
  - multiplayer
  - developer-experience
  - docs
milestone: m-0
dependencies:
  - TASK-22
  - TASK-23
documentation:
  - AGENTS.md
  - docs/setup.md
  - docs/stack.md
  - docs/protocol.md
  - DEVELOPMENT.md
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make `bun run dev` the canonical local development command for Block & Horde so day-to-day development uses one URL with HMR and the local Worker/Durable Object signaling path needed for room creation and WebRTC testing. `preview:cloudflare` should remain a production-build preview/deployment smoke path, not the command people reach for when actively developing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 `bun run dev` starts a local development server with frontend HMR and the Worker/Durable Object signaling path available for room creation.
- [x] #2 The canonical local multiplayer URL is documented for `bun run dev`; `preview:cloudflare` is documented only as production-build preview/smoke validation.
- [x] #3 Host room creation and invite join work through the same signaling protocol under the dev command without TURN configuration.
- [x] #4 Validation covers lint, typecheck, unit tests, Cloudflare dry-run, Worker smoke, multi-client dev flow, docs, and whitespace checks, or any limitation is captured in the final summary.
- [x] #5 No separate local fallback signaling implementation or compatibility runtime is introduced.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep `bun run dev` as the single local development entry point.
2. Run Nuxt dev internally with HMR and set `BLOCK_AND_HORDE_NUXT_DEV_ORIGIN=1` so Nuxt does not load the production-only Worker entry during dev.
3. Run a local Wrangler Worker from `wrangler.dev.jsonc` on the public dev URL; that Worker handles `/api/signaling` with the shared signaling router and `RoomSignalingDurableObject`, then proxies page and asset requests to Nuxt dev.
4. Keep `preview:cloudflare` as production-build preview/smoke validation, not the everyday local dev command.
5. Update docs and validation harnesses so local multiplayer testing targets `bun run dev` and the same room signaling protocol.
6. Run targeted dev/HMR/signaling checks, multi-client validation, lint, typecheck, tests, Cloudflare dry-run, Worker smoke, `bun run validate`, and `git diff --check`; then finalize TASK-24.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Discovery found the official Cloudflare Vite plugin is not the right direct integration for this Nuxt/Nitro setup today: the package README says broader full-stack framework support is still coming, and adding a dev Worker that imported the production Worker entry pulled in Nitro virtual modules before build output existed. The implementation uses a dev Worker proxy instead: it keeps signaling on the same Worker/Durable Object code path while Nuxt dev supplies HMR behind the Worker URL.

Implemented `bun run dev` as the single local multiplayer development entry point. The command starts Nuxt dev internally for HMR, starts local Wrangler on `http://127.0.0.1:8787`, routes `/api/signaling` through the shared Worker/Durable Object signaling handler, and proxies page/assets to Nuxt dev. `preview:cloudflare` remains production-build preview/smoke validation.

Validation passed after implementation: `bun run validate`, `bun run smoke:worker`, `bun run validate:multi-client`, and `git diff --check`. The multi-client harness was verified in default mode, so it starts `bun run dev` itself and validates host creation, invite join, peer connection, readiness, match start, and game route mount.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Made `bun run dev` the canonical local multiplayer runtime. It now starts Nuxt dev with HMR behind a local Wrangler Worker on `http://127.0.0.1:8787`; the Worker uses the shared `/api/signaling` router and `RoomSignalingDurableObject`, then proxies normal app requests to Nuxt dev. Updated development docs, stack docs, AGENTS.md, the multi-client harness, Cloudflare config validation, and bootstrap tests so local multiplayer testing targets the single dev command while `preview:cloudflare` remains production-build preview/smoke validation.

Validation passed: `bun run validate`, `bun run smoke:worker`, `bun run validate:multi-client`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
