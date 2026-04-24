---
id: TASK-2
title: Bootstrap the web application
status: Done
assignee:
  - Worker TASK-2
created_date: '2026-04-24 20:04'
updated_date: '2026-04-24 20:57'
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
- [x] #1 A Nuxt 4 application with Vue 3, TypeScript, and Tailwind CSS 4 is present in the repo with selected package versions pinned in the lockfile.
- [x] #2 The application is configured to build for Cloudflare Workers hosting.
- [x] #3 The project includes package scripts for local development, linting, typechecking, tests, and Cloudflare-targeted build validation.
- [x] #4 The app has a minimal route structure suitable for a public entry page and a future client-only game route.
- [x] #5 Validation commands required by AGENTS.md can run locally and their current results are documented in the task notes or final summary.
- [x] #6 No gameplay simulation, WebRTC session logic, or Durable Object room logic is introduced in this bootstrap task.
- [x] #7 The selected Nuxt, Vue, Tailwind, PixiJS, Rapier, and Cloudflare package versions are documented in the relevant setup or stack documentation.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Context classification: L2 foundation/bootstrap because this creates the app runtime, package manager setup, build tooling, validation scripts, and Cloudflare target configuration.

Implementation plan:
1. Scaffold the direct canonical Nuxt 4 app shape in the repo root using pnpm, Vue 3, TypeScript, Tailwind CSS 4 via the official Tailwind Vite plugin, and Cloudflare Workers/Nitro configuration.
2. Add only minimal routes: the public entry page and a client-only future game route placeholder. Do not add gameplay simulation, WebRTC, signaling, Durable Object room logic, compatibility paths, or migration/fallback logic.
3. Add package scripts for dev, lint, typecheck, tests, normal build, and Cloudflare-targeted build validation.
4. Add minimal Vitest and ESLint configuration that matches Nuxt 4 and can validate the bootstrap app.
5. Document selected package versions and setup/validation commands in a small setup/development doc without touching docs/gameplay.md.
6. Run lint, typecheck, tests, and Cloudflare-targeted build validation; record exact results in task notes/final summary, then check acceptance criteria and DoD items that are actually satisfied.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the direct canonical bootstrap app shape: Nuxt 4 app directory, Vue 3 runtime, TypeScript config, Tailwind CSS 4 through @tailwindcss/vite, Cloudflare Workers/Nitro cloudflare_module config, Vitest, ESLint, pnpm lockfile, and setup docs. Added only / and /game routes; /game is a client-only placeholder. No gameplay simulation, WebRTC, signaling, or Durable Object room logic was added.

Validation completed: pnpm validate passed, covering pnpm lint, pnpm typecheck, pnpm test, pnpm validate:cloudflare, Nuxt Cloudflare build, and wrangler --cwd .output deploy --dry-run. The Cloudflare build still emits non-fatal Vite sourcemap warnings from nuxt:module-preload-polyfill and @tailwindcss/vite, but exits 0 and the Wrangler dry-run succeeds.

Runtime smoke check completed: pnpm dev --host 127.0.0.1 --port 3000 starts with Cloudflare dev emulation, and curl -I http://127.0.0.1:3000/ plus curl -I http://127.0.0.1:3000/game both return HTTP 200.

Supervisor review follow-up: removing the /game ClientOnly fallback slot so the client-only placeholder uses no fallback-shaped slot/pattern. Scope remains limited to TASK-2.

Supervisor review follow-up completed: removed the /game ClientOnly #fallback slot, verified no fallback slot/pattern remains in app/pages/game.vue, reran pnpm validate successfully, and confirmed / plus /game return HTTP 200 from pnpm dev.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Bootstrapped the Block & Horde Nuxt 4 web app with Vue 3, TypeScript, Tailwind CSS 4, pnpm locking, ESLint, Vitest, and Cloudflare Workers/Nitro configuration.
- Added the minimal public entry route and client-only /game placeholder route, with no ClientOnly fallback slot/pattern and no gameplay simulation, WebRTC, signaling, or Durable Object logic.
- Documented selected package versions and setup/validation commands in docs/setup.md.

Validation:
- pnpm validate passed: lint, typecheck, tests, Cloudflare build, and Wrangler dry-run.
- pnpm dev --host 127.0.0.1 --port 3000 starts successfully; / and /game return HTTP 200.
- rg confirmed no fallback/#fallback text remains in the game route.
- Nuxt/Vite build emits non-fatal sourcemap warnings from nuxt:module-preload-polyfill and @tailwindcss/vite; build and dry-run complete successfully.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
