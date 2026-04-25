---
id: TASK-23
title: Make direct WebRTC the current local multiplayer baseline
status: Done
assignee:
  - Codex
created_date: '2026-04-25 15:16'
updated_date: '2026-04-25 15:28'
labels:
  - multiplayer
  - networking
  - testing
milestone: m-0
dependencies:
  - TASK-10
  - TASK-11
  - TASK-12
  - TASK-17
  - TASK-18
documentation:
  - AGENTS.md
  - docs/stack.md
  - docs/protocol.md
  - docs/setup.md
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the current multiplayer room contract direct WebRTC only so local development and local two-browser testing work without Cloudflare Realtime TURN secrets. Signaling must still run through the local Cloudflare Worker and Durable Object path. Cloudflare Realtime TURN should be removed from the current runtime contract and tracked only as later work.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local room creation through `wrangler dev` signaling succeeds without Cloudflare Realtime TURN environment variables or secrets.
- [x] #2 Host and guest clients receive the current canonical ICE configuration for direct WebRTC and can establish a local DataChannel connection through the existing room flow.
- [x] #3 The multi-client validation harness passes locally through the Worker/Durable Object signaling path without TURN credentials.
- [x] #4 Canonical docs describe direct WebRTC as the current networking contract and keep Cloudflare Realtime TURN out of the current setup/deployment requirements.
- [x] #5 Runtime code and tests do not keep TURN fallback, placeholder credential, or dual direct/TURN branches for the current version.
- [x] #6 Lint, typecheck, unit tests, Cloudflare dry-run validation, Worker smoke, and the local multi-client harness pass or any limitation is explicitly documented in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Trace current TURN-dependent signaling, protocol, browser room clients, smoke scripts, multi-client harness, and tests.
2. Replace the current runtime networking contract with direct WebRTC ICE: signaling returns the canonical direct ICE configuration and no longer requires or refreshes Cloudflare Realtime TURN credentials.
3. Remove current TURN credential generation/runtime validation code, tests, docs, script placeholder credentials, and protocol refresh messages instead of leaving fallback or dual-path behavior.
4. Update unit tests and smoke scripts so local Worker/Durable Object signaling and the multi-client harness are required to pass without TURN secrets.
5. Update canonical docs to describe direct WebRTC as the current contract and local Worker signaling as the local testing baseline; do not document TURN as a current setup requirement.
6. Run lint, typecheck, tests, Cloudflare dry-run, Worker smoke, local multi-client harness, and whitespace checks; record completion in Backlog.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented direct WebRTC as the current multiplayer baseline. Signaling now returns `iceServers: []` on room creation and join, the browser clients construct `RTCPeerConnection` from that direct configuration, and the TURN credential provider, refresh protocol, placeholder smoke behavior, and TURN-specific tests were removed. Worker smoke now requires successful Durable Object room creation without TURN environment variables, and the multi-client harness starts local Worker preview through Bun and validates host/guest DataChannel flow through local signaling.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Local multiplayer now runs through the same Worker/Durable Object signaling path without any TURN configuration. The canonical signaling responses for host creation and guest join include `iceServers: []`; browser clients use that direct ICE configuration for host and guest `RTCPeerConnection` setup. Removed the Cloudflare Realtime TURN runtime module, refresh messages, expiration timers, TURN placeholder smoke logic, and TURN-specific tests. Updated protocol, stack, setup, README, DEVELOPMENT, and AGENTS docs so current setup and deployment do not require relay credentials.

Validation passed: `bun run lint`, `bun run typecheck`, `bun run test`, `bun run validate:cloudflare`, `bun run smoke:worker`, `bun run validate:multi-client`, `bun run validate`, and `git diff --check`. The multi-client harness created a local invite on `http://127.0.0.1:8787`, established the host/guest DataChannel connection, propagated guest readiness, started the match, and mounted `/game` in both browser contexts. Build output still reports the existing Nuxt/Tailwind sourcemap warnings and large client chunk warning; they are non-fatal and unchanged in behavior.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
