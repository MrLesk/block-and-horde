---
id: TASK-109
title: Add a scenario sandbox with dev commands behind bun run test-env
status: Done
assignee: []
created_date: '2026-07-11 22:49'
updated_date: '2026-07-11 23:06'
labels: []
dependencies: []
ordinal: 149000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a development sandbox that runs the real host authority and Bevy presentation in a browser page where scenarios can be composed directly: spawn any enemy kind at a position, place barricades and hazards, move fighters, grant Momentum credits, heal fighters, and toggle wave spawning. The sandbox starts with one command (bun run test-env), is driveable from page controls and from a window-level scripting API so agents can exercise changes and capture screenshots, and its simulation commands compile only behind a dev-harness cargo feature that never ships in the deployed runtime.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 bun run test-env builds a dev-harness WASM runtime into a gitignored directory and serves the sandbox page locally
- [x] #2 Dev commands can spawn each enemy kind at a chosen position, place the four buildable objects with real placement validation, move fighters, grant credits with milestone unlocks, heal fighters, and disable wave spawning
- [x] #3 The sandbox page renders through the canonical Bevy presentation and exposes the same commands through page controls and a window scripting API
- [x] #4 The dev-harness feature is excluded from the production runtime build and its commands are covered by Rust tests
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a dev-harness cargo feature exposing DevCommand on MatchAuthority and a devCommand web export.
2. Gate wave spawning behind a sandbox-inserted resource and reuse canonical placement validation for positioned placement.
3. Serve a standalone sandbox page that loads the dev runtime, drives the fixed-tick clock on a throttle-tolerant timer, and exposes click tools plus window.sandbox.
4. Build and serve everything from one bun run test-env command and document it in DEVELOPMENT.md.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Dev commands: spawnEnemy (immediately active, current-wave health, enemy-cap outcome), placeObject (canonical validation, no ammo or cooldown), movePlayer (arena-clamped, knockback cleared), grantCredits (real milestone unlocks), healPlayers, setWaveSpawning. The sandbox registers idle fighters, disables waves by default, auto-heals every second, and steps up to a second per timer fire so throttled embedded browsers keep near-real-time pace; presentation refreshes after every command so composing works while paused. Verified live in a browser: barricade wall placed with spawn-footprint rejection observed, a brute broke a barricade and reached fighters, a runner died to a trip charge granting exactly two Momentum credits, and a spitter held its ranged band. Production build check: generated public/game-runtime loader contains zero devCommand references; the dev runtime builds to gitignored tmp/test-env.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
bun run test-env builds a dev-harness WASM runtime into gitignored tmp/test-env/game-runtime and serves a sandbox page on 127.0.0.1:4280 where scenarios are composed against the real host authority and Bevy presentation: click tools and a window.sandbox scripting API spawn any enemy kind at any position, place the four buildable objects with canonical validation, move fighters, grant Momentum credits with real milestone unlocks, heal fighters, toggle wave spawning, pause, restart, and step exact ticks. The dev-harness feature compiles only for the sandbox (production loader has zero devCommand references) and its commands are covered by five Rust tests run by test:game. Verified: cargo fmt/check with and without the feature, 114 production plus 5 dev-harness tests, eslint, production build grep, and a live browser session where a spawned squad fought through placed defenses under canonical rules.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
