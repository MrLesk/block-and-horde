---
id: TASK-13
title: Configure TURN relay fallback
status: Done
assignee:
  - Worker TASK-13
created_date: '2026-04-24 20:05'
updated_date: '2026-04-25 11:46'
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
- [x] #1 The backend generates or provides WebRTC ICE configuration using Cloudflare Realtime TURN according to the deployed environment's configuration model.
- [x] #2 Long-term TURN keys, TURN token IDs, and Cloudflare API tokens stay server-side and are never exposed to browser clients.
- [x] #3 Browsers receive only short-lived ICE server credentials suitable for WebRTC peer connection configuration.
- [x] #4 TURN credential TTL, refresh behavior using peer connection reconfiguration where needed, and expiration handling are documented and implemented.
- [x] #5 Browser peer connections use the configured STUN and TURN servers for host and guest sessions.
- [x] #6 The app handles missing or invalid TURN configuration as an operator or deployment configuration problem, not as a different gameplay mode.
- [x] #7 Player-facing failures explain that the room connection could not be established without exposing unnecessary TURN or ICE details.
- [x] #8 Operator documentation describes required Cloudflare Realtime TURN configuration and secrets.
- [x] #9 Validation covers peer connection configuration and includes a manual test plan for restrictive-network fallback where full automation is not practical.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog execution/finalization guidance, docs/stack.md, docs/protocol.md, docs/setup.md, TASK-10/TASK-11/TASK-12/TASK-18 records, and Cloudflare Realtime TURN credential generation docs. 2. Define the canonical TURN environment contract for Workers without adding fallback modes, dual contracts, or browser-exposed long-term secrets. 3. Implement server-side short-lived ICE credential generation/config validation and pass only browser-safe ICE server entries through the existing signaling messages. 4. Wire host and guest peer connections to use the canonical ICE configuration from signaling. 5. Document operator configuration, TTL/refresh/expiration behavior, and player-facing failure behavior in current-state language. 6. Add focused tests for configuration validation, credential exposure boundaries, peer connection configuration, and missing/invalid operator config errors. 7. Run lint, typecheck, full tests, Cloudflare validation, git diff --check, and a local signaling/room smoke where practical before finalization.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Supervisor assignment: worker owns TURN relay configuration for TASK-13. Write scope includes Cloudflare signaling/TURN config modules, browser peer connection configuration, docs/setup or canonical networking docs, and TASK-13 tests. Avoid unrelated diagnostics/performance harness work owned by TASK-15. Hard constraint: no backward compatibility, fallback modes, legacy shapes, shims, dual-read/dual-write paths, or gameplay logic in Workers/Durable Objects. Missing or invalid TURN configuration must be treated as an operator/deployment configuration error, not as a silent alternate gameplay mode. Worker must not commit; final status must list files changed, validation run, blockers, and need help.

Worker TASK-13 started implementation. Mandatory first-pass instructions read: AGENTS.md, AGENT-SPAWN-NOTES.md, Backlog overview/execution/finalization resources and tool guidance, context-hunter skill, and TASK-13 task details. Next step is focused discovery across canonical docs, dependency task records, current Cloudflare TURN credential docs, and existing signaling/peer connection code before edits.

Context-hunter L2 brief: reviewed canonical stack/protocol/setup docs, TASK-10/TASK-11/TASK-12/TASK-18 task records, current Cloudflare Realtime TURN credential docs, and existing signaling/room/session tests. Closest patterns are strict protocol validation in server/cloudflare/signaling/protocol.ts and app/game/multiplayer/signaling.ts, RoomSignalingCoordinator-owned room response logic, browser room clients creating RTCPeerConnection only from signaling-provided iceServers, and fake socket/peer test harnesses. Main implementation risk is TURN credential refresh: extending the canonical signaling protocol directly with accepted-peer refresh request/response keeps one room transport contract and avoids fallback modes or alternate gameplay paths.

Implemented TURN relay configuration path: added server-only Cloudflare Realtime TURN credential generation/validation, extended signaling with accepted-peer ICE config refresh, wired host/guest RTCPeerConnection creation and setConfiguration refresh handling, and updated operator/protocol docs plus targeted tests. Targeted validation passed: pnpm test tests/signaling-turn.test.ts tests/signaling-room.test.ts tests/game-multiplayer-room.test.ts. pnpm typecheck passed. pnpm lint initially found one test import-style issue; fixed and reran pnpm lint successfully.

Validation update: git diff --check passed; pnpm validate:cloudflare passed with existing Nuxt/Tailwind sourcemap and chunk-size warnings. Full pnpm test currently fails in tests/game-multiplayer-session.test.ts on peerLatencyMs expected 0 but received null. The failing assertion is in TASK-15-owned performance/room health diagnostics code, not in TASK-13 TURN files; I did not edit that area. TASK-13 remains In Progress with DoD tests/final summary/status not completed until the shared-worktree full test blocker is resolved. Local full TURN room smoke was not run because valid Cloudflare Realtime TURN key/API token env values are not available in this session; automated TASK-13 coverage uses stubbed Cloudflare TURN credential responses.

Supervisor review fix: encoded Cloudflare Realtime TURN's documented 48-hour / 172800-second maximum credential TTL as canonical config validation. TTL values above 172800 now fail as operator/deployment configuration errors before Cloudflare credential generation. Updated docs/setup.md and docs/protocol.md to document the max TTL and refresh expectation, and added signaling-turn test coverage for the boundary. Source checked: Cloudflare Realtime TURN FAQ and generate-credentials docs.

Final validation after supervisor TTL review fix: targeted TASK-13 tests passed, pnpm lint passed, pnpm typecheck passed, full pnpm test passed (18 files / 89 tests), pnpm validate:cloudflare passed with existing Nuxt/Tailwind sourcemap and chunk-size warnings, and git diff --check passed. TASK-13 DoD test/final-summary items are now checked. No commit was made.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added Cloudflare Realtime TURN credential generation and validation for room signaling. The Worker requires server-side TURN key id, API token, and TTL configuration, calls Cloudflare's generate-ice-servers endpoint, and sends browsers only sanitized short-lived RTCIceServer entries plus an expiry timestamp.
- Added the canonical 48-hour / 172800-second maximum TURN credential TTL validation from Cloudflare Realtime TURN docs. TTL values above that limit now fail as operator/deployment configuration errors before credential generation.
- Extended the signaling protocol with accepted-peer ICE config refresh and browser-safe ICE config responses, and wired host/guest room clients to create peer connections from signaling-provided ICE servers, refresh active peer connections with RTCPeerConnection.setConfiguration(), and fail plainly if credentials expire before refresh.
- Updated operator/protocol docs with required TURN secrets, TTL/refresh/expiration behavior, and the restrictive-network manual validation plan.

Verification:
- `pnpm test tests/signaling-turn.test.ts tests/signaling-room.test.ts tests/game-multiplayer-room.test.ts` passed.
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed: 18 files / 89 tests.
- `pnpm validate:cloudflare` passed with existing Nuxt/Tailwind sourcemap and large chunk warnings.
- `git diff --check` passed.

Manual TURN relay smoke was not run because valid Cloudflare Realtime TURN key/API token secrets are not available in this session; the documented manual plan covers restrictive-network relay validation.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
