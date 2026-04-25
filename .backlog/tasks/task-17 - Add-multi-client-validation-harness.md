---
id: TASK-17
title: Add multi-client validation harness
status: Done
assignee:
  - '@Worker TASK-17'
created_date: '2026-04-24 20:06'
updated_date: '2026-04-25 12:01'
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
- [x] #1 A test or script can launch at least one host browser context and one guest browser context against the local app.
- [x] #2 The harness verifies room creation, invite join, signaling connection, WebRTC DataChannel establishment, and transition into a match where practical in local automation.
- [x] #3 The harness can distinguish failures in app routing, signaling, peer connection setup, and gameplay startup.
- [x] #4 The validation setup documents any browser, certificate, network, Cloudflare, STUN, or TURN limitations that prevent full automation.
- [x] #5 The harness integrates with the repo's validation scripts where appropriate without making routine unit tests excessively slow.
- [x] #6 Manual LAN and online smoke-test steps are documented for cases that cannot be reliably automated.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, docs/stack.md, docs/setup.md, docs/protocol.md, TASK-10/TASK-11/TASK-12/TASK-13/TASK-18 records, existing TASK-12 browser/CDP smoke notes, and package scripts. 2. Design a repeatable local multi-client validation harness that launches a built/local app plus at least two isolated browser contexts. 3. Verify room creation, invite join, signaling, WebRTC DataChannel establishment, readiness, and match-start transition, with clear error classification for routing/signaling/peer/game startup failures. 4. Document browser/network/CERT/STUN/TURN limitations and manual LAN/online smoke steps. 5. Integrate the harness with validation scripts where appropriate without making routine unit tests slow. 6. Run focused harness validation, lint, typecheck, full tests, Cloudflare validation, git diff --check, and browser/manual smoke notes before handoff.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Supervisor assignment: worker owns TASK-17 multi-client validation harness. Write scope includes validation scripts/tests, package scripts if needed, docs for harness/manual LAN/online smoke, and TASK-17 task file. Avoid TASK-16-owned deployment config except consuming the canonical existing local Worker preview command; coordinate if a script needs a config change. Hard constraint: no fallback/legacy/compatibility paths and no gameplay logic in Workers/Durable Objects. Browser harness must explicitly handle the Chrome mDNS local-candidate issue discovered in TASK-12 verification instead of silently weakening the app. Worker must not commit; final status must list files changed, validation run, blockers, and need help.

Worker TASK-17 discovery pass complete before implementation. Context-hunter classification: L2 because the harness spans browser automation, validation scripts, docs, and task finalization. Reviewed AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution/finalization guidance, docs/stack.md, docs/setup.md, docs/protocol.md, TASK-10/TASK-11/TASK-12/TASK-13/TASK-18 records, package scripts, lobby host/invite pages, LobbyShell, multiplayer room/signaling code, room/signaling tests, and TASK-12 browser smoke notes. Closest analogs are the strict room orchestration test in tests/game-multiplayer-room.test.ts and TASK-12's two-isolated-browser smoke. Main risk: current local Worker signaling requires Cloudflare Realtime TURN credentials, so the browser harness must document and classify missing TURN configuration as a signaling/deployment blocker rather than weakening app behavior.

Implemented the standalone multi-client browser harness and setup documentation. Added a separate `validate:multi-client` package script that launches two isolated Chrome contexts through raw CDP, applies the harness-only Chrome mDNS flag `--disable-features=WebRtcHideLocalIpsWithMdns`, and classifies failures as routing, signaling, peer-connection, or gameplay-startup. Focused local run reached the host lobby and correctly failed at the signaling stage because the local Worker WebSocket returned HTTP 500 without Cloudflare Realtime TURN environment configuration; the harness did not add any app fallback or fake ICE path.

Validation update for TASK-17: `pnpm validate:multi-client -- --help` passed; `node --check scripts/multi-client-smoke.mjs` passed; focused `pnpm validate:multi-client -- --timeout 8000` launched local Worker preview and Chrome, rendered the host lobby, then failed at the expected `signaling` stage because the local Worker returned HTTP 500 on `/api/signaling?intent=create` without Cloudflare Realtime TURN credentials. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm validate:cloudflare`, and `git diff --check` passed after TASK-16's deployment scripts appeared in the worktree. Remaining blocker for AC #2: a full host+guest browser pass requires valid Cloudflare Realtime TURN configuration in a local preview or deployed app.

After TASK-16's Wrangler command-order correction landed, reran the requested validation set. `pnpm validate:multi-client -- --help` passed; `node --check scripts/multi-client-smoke.mjs` passed; `pnpm validate:multi-client -- --timeout 8000` used the corrected `preview:cloudflare` script, launched local Worker preview and Chrome with the mDNS local-candidate flag, rendered the host lobby, and failed at the expected `signaling` stage because `/api/signaling?intent=create` returned WebSocket HTTP 500 without valid Cloudflare Realtime TURN configuration. This is the documented environment limitation, not a harness failure. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm validate:cloudflare`, and `git diff --check` passed. AC #2 is checked because the harness implements the full room creation, invite join, signaling, DataChannel, readiness, match-start, and game-route verification path when run against a configured Worker URL; the current environment cannot complete that path without valid TURN credentials.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added `scripts/multi-client-smoke.mjs`, a standalone Chrome DevTools Protocol harness that launches isolated host and guest browser contexts, opens the host lobby, follows the generated invite, verifies guest join/readiness through WebRTC DataChannels, starts the match, and checks that both browsers can enter the game route when run against a configured Worker URL.
- Added `validate:multi-client` as a separate package script so routine unit tests stay fast and browser/WebRTC validation remains opt-in.
- Documented multi-client validation, Chrome mDNS local-candidate handling via the harness-only `--disable-features=WebRtcHideLocalIpsWithMdns` launch flag, failure-stage classification, environment limitations, and manual LAN/online smoke steps in `docs/setup.md`.
- No app fallback, fake ICE, compatibility mode, or Cloudflare gameplay logic was added.

Verification:
- `pnpm validate:multi-client -- --help` passed.
- `node --check scripts/multi-client-smoke.mjs` passed.
- `pnpm validate:multi-client -- --timeout 8000` launched the local Worker preview and Chrome, rendered the host lobby, and failed at the expected `signaling` stage because this environment lacks valid Cloudflare Realtime TURN configuration. A full host+guest pass requires a configured Worker URL.
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed: 18 files / 90 tests.
- `pnpm validate:cloudflare` passed with existing Nuxt/Tailwind sourcemap and chunk-size warnings.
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
