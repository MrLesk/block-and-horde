---
id: TASK-41
title: Keep pushed enemies facing their target
status: Done
assignee:
  - Codex
created_date: '2026-04-29 21:07'
updated_date: '2026-04-29 21:19'
labels:
  - gameplay
  - rendering
dependencies: []
modified_files:
  - app/game/rendering/render-frame.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Change enemy render facing so zombies and other enemies keep facing their target player while bullets, explosions, or knockback move them away. Enemy travel direction from pushback must not make the model turn away from the player it is pursuing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Active enemies with a target player face that target even when their velocity or knockback velocity points in another direction.
- [x] #2 Enemies without a target still use movement or knockback direction as a fallback facing cue.
- [x] #3 Renderer tests cover pushed enemy facing against the target player.
- [x] #4 Canonical visual-language docs describe enemy facing from target direction rather than pushback travel.
- [x] #5 Targeted tests and project validation pass.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Implementation plan approved by the user's direct request:
1. Update enemy render rotation in `app/game/rendering/render-frame.ts` so target-player facing wins over movement or knockback vectors when a target exists.
2. Preserve movement/knockback fallback facing for enemies without a target.
3. Add renderer test coverage for a pushed enemy whose velocity points away from the player while its model still faces the player.
4. Update `docs/visual-language.md` to describe target-facing enemies during pushback.
5. Run targeted tests, then lint/typecheck/full test validation, and commit the task with its code/docs changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Updated enemy render rotation so a target player takes priority over velocity and knockback vectors. Enemies without a target still fall back to movement direction, then knockback. Added a renderer test where velocity and knockback point away from the target while the enemy remains visually faced toward the player.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Changed enemy render facing to keep enemies looking at their target player during bullet/explosion pushback.
- Preserved movement/knockback fallback facing for enemies without a target.
- Updated visual-language docs and renderer tests for the new facing contract.

Validation:
- `bun test tests/game-rendering.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `git diff --check`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
