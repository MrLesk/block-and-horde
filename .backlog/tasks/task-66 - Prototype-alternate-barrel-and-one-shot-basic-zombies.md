---
id: TASK-66
title: Prototype alternate barrel and one-shot basic zombies
status: Done
assignee:
  - Codex
created_date: '2026-05-06 21:02'
updated_date: '2026-05-06 21:09'
labels: []
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/simulation.md
  - docs/visual-language.md
  - docs/stack.md
modified_files:
  - app/game/rendering/three-renderer.ts
  - app/game/simulation/simulation-core.ts
  - docs/gameplay.md
  - docs/simulation.md
  - tests/game-enemies.test.ts
priority: medium
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Create a second from-scratch procedural explosive barrel visual pass and update barrel explosion gameplay so standard/basic zombies are killed immediately by a barrel blast. Treat level 1 zombies as the canonical `zombie` enemy kind, not brutes or runners. Keep the visual change in the Three.js barrel model and keep gameplay authority in the host simulation.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The runtime barrel model has a distinct alternate stylized look from the previous pass while still reading as an explosive prop at combat zoom.
- [x] #2 A barrel explosion defeats a standard `zombie` enemy caught in the blast in one simulation resolution.
- [x] #3 The change does not add special-case damage behavior for brutes or runners unless existing health/damage rules already make them die.
- [x] #4 Canonical docs and tests reflect the barrel explosion damage behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the renderer change scoped to `createBarrelModel()` in `app/game/rendering/three-renderer.ts`, replacing the current pass with a distinct alternate stylized explosive prop.
2. Keep barrel explosions authoritative in `app/game/simulation/simulation-core.ts`; when the explosion source is a barrel and the affected enemy kind is `zombie`, apply enough enemy damage to defeat that zombie immediately while leaving brutes and runners on the existing scaled explosion damage path.
3. Add or update focused simulation tests in `tests/game-enemies.test.ts` to prove a barrel blast one-shots a standard zombie and does not one-shot a brute by special case.
4. Update canonical gameplay/simulation docs for the new barrel behavior.
5. Verify with targeted rendering/simulation tests plus lint, typecheck, and the full unit test suite; use the existing local browser page to screenshot the alternate barrel.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the approved plan. The alternate barrel is an octagonal squat hazard drum with a yellow top plate, black fuse cap, front hazard stripe, and side cage rails. Barrel-source explosions now defeat standard `zombie` enemies immediately while brutes and runners continue through the existing scaled explosion damage path. Targeted rendering and enemy tests passed; full lint, typecheck, and unit tests passed after removing an unused import and adding an entity id guard.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Replaced the barrel visual pass with a distinct alternate procedural hazard drum in `app/game/rendering/three-renderer.ts`.
- Updated authoritative explosion handling so barrel-sourced blasts immediately defeat standard `zombie` enemies while brutes and runners keep normal scaled explosion damage.
- Added a focused enemy simulation test for basic zombie one-shot behavior and stronger-variant non-special-case behavior.
- Updated canonical gameplay and simulation docs for the new barrel rule.

Verification:
- `bun test tests/game-enemies.test.ts`
- `bun test tests/game-rendering.test.ts`
- `bun run lint`
- `bun run typecheck`
- `bun run test`
- Refreshed `http://127.0.0.1:8788/game` in the in-app browser; current narrow viewport keeps most barrels off camera during the running view.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
