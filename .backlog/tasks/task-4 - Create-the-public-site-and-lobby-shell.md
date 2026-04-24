---
id: TASK-4
title: Create the public site and lobby shell
status: Done
assignee:
  - '@Worker TASK-4'
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 21:03'
labels:
  - frontend
  - ux
  - lobby
milestone: MVP foundation
dependencies:
  - TASK-1
  - TASK-2
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Build the first user-facing website surfaces for players. This task owns the public entry point and lobby shell for hosting and joining rooms. It should not implement the game runtime route, real multiplayer connections, or game simulation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A public entry page introduces Block & Horde and gives players clear paths to host a room or join an invited room.
- [x] #2 A lobby shell exists for the host path and the guest invite path.
- [x] #3 The lobby copy is written from the relevant player actor's point of view and avoids unnecessary WebRTC, ICE, TURN, Durable Object, or signaling terminology.
- [x] #4 The UI is responsive across desktop and mobile viewport sizes, with no overlapping text or controls.
- [x] #5 The lobby can link or navigate toward the game route once it exists, but this task does not own the client-only game runtime mount.
- [x] #6 Relevant UI tests or component/page-level validation are added according to the app's established test setup.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context classification: L1 bounded public/lobby UI work. Closest local analogs are the existing Nuxt page placeholders in app/pages/index.vue and app/pages/game.vue, with node-based Vitest file assertions in tests/bootstrap.test.ts. Main risk is making product or networking promises before room creation exists, so the lobby remains a player-facing shell with no connection logic.

1. Replace app/pages/index.vue with a polished responsive public entry page that introduces Block & Horde and links players to host a room or open an invite shell.
2. Add host and guest lobby routes under app/pages/lobby/ using a small shared lobby component under app/components/lobby/ for actor-specific copy, player slots, and clear navigation toward /game without touching app/pages/game.vue.
3. Keep all copy player-centered and omit networking/backend terminology from player-facing surfaces.
4. Add focused Vitest file-level UI validation for route files, host/join paths, forbidden lobby terminology, and the game-route handoff link.
5. Run pnpm lint, pnpm typecheck, pnpm test, pnpm validate:cloudflare or pnpm validate, plus a dev-server smoke check if practical.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the public entry page and lobby shell within TASK-4 ownership: app/pages/index.vue, app/pages/lobby/host.vue, app/pages/invite/[roomCode].vue, app/components/lobby/LobbyShell.vue, and tests/public-lobby.test.ts. The shell intentionally uses static room/invite placeholders and no room connection or game runtime logic.

Validation passed: pnpm lint, pnpm typecheck, pnpm test, and pnpm validate:cloudflare. Dev smoke started Nuxt on http://127.0.0.1:3001 because 3000 was occupied; /, /lobby/host, /invite/ember-27, and /game all returned HTTP 200. The dev process logged a Cloudflare dev proxy SQLite lock from the parallel environment, but route smoke still completed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Reworked the public entry route into a responsive player-facing Block & Horde landing surface with clear host and invite paths.
- Added host and guest lobby shell routes using a shared lobby component, including player-slot state, room/invite copy, and a direct handoff link to /game without adding multiplayer or game-runtime logic.
- Added focused Vitest file-level validation for public/lobby route structure, player-facing terminology, responsive class coverage, and game-route handoff.

Validation:
- pnpm lint
- pnpm typecheck
- pnpm test
- pnpm validate:cloudflare
- Dev smoke: Nuxt used http://127.0.0.1:3001 because 3000 was occupied; /, /lobby/host, /invite/ember-27, and /game returned HTTP 200. A Cloudflare dev proxy SQLite lock appeared in the parallel environment after startup, but the route smoke completed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
