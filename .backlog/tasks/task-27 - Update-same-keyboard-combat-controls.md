---
id: TASK-27
title: Update same-keyboard combat controls
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:32'
updated_date: '2026-04-25 21:35'
labels:
  - controls
  - gameplay
  - runtime
milestone: m-0
dependencies:
  - TASK-26
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/protocol.md
  - app/game/runtime/keyboard-input.ts
  - tests/game-runtime.test.ts
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Change same-keyboard combat controls so player 1 switches weapons with Q/E and can fire with left Shift, while player 2 switches weapons with comma/period and fires with right Shift. Preserve the existing host/local input authority model and keep docs/tests current.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player 1 weapon switching uses Q for previous and E for next while retaining mouse-based aiming.
- [x] #2 Player 1 can fire from the keyboard with left Shift without requiring mouse input.
- [x] #3 Player 2 weapon switching uses comma for previous and period for next.
- [x] #4 Player 2 can fire with right Shift.
- [x] #5 Focused runtime tests and canonical controls docs are updated; lint, typecheck, targeted tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Update the keyboard input layer's canonical fire and weapon-switch key maps for both local players.
2. Remove obsolete mouse-button/wheel and old keyboard combat mappings from runtime input so the docs and implementation have one current control model.
3. Update runtime tests to cover Q/E, comma/period, left Shift, right Shift, and release behavior.
4. Update canonical gameplay controls docs.
5. Run targeted runtime tests plus lint, typecheck, and whitespace checks.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the canonical same-keyboard combat mapping using KeyboardEvent.code so left and right Shift are distinct physical keys: player 1 fires with ShiftLeft and switches weapons with Q/E; player 2 fires with ShiftRight and switches weapons with comma/period.

Removed obsolete runtime listeners for player-1 mouse-button fire and mouse-wheel weapon switching so the input model has one canonical combat mapping.

Verification passed: bun test tests/game-runtime.test.ts; bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts; bun run test; bun run lint; bun run typecheck; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Updated local same-keyboard combat controls to the canonical mapping requested for Block & Horde. Player 1 now keeps WASD movement and mouse aiming, fires with left Shift, and switches weapons with Q/E. Player 2 keeps arrow movement and IJKL aiming, fires with right Shift, and switches weapons with comma/period. The runtime input layer no longer registers the obsolete mouse-fire, mouse-wheel, numeric weapon, Enter, ControlRight, or O/P combat paths.

Updated focused runtime coverage and the local-playable input flow to assert the new controls, and updated docs/gameplay.md so the canonical controls match runtime behavior.

Validation passed: bun test tests/game-runtime.test.ts; bun test tests/game-runtime.test.ts tests/game-local-playable.test.ts; bun run test; bun run lint; bun run typecheck; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
