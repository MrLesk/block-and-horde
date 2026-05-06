---
id: TASK-61
title: Render readable equipped weapons in player hands
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-06 17:19'
updated_date: '2026-05-06 17:29'
labels:
  - rendering
  - threejs
  - player
  - weapons
  - visual-polish
dependencies: []
documentation:
  - app/game/rendering/types.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
modified_files:
  - app/game/rendering/types.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
  - .backlog/tasks/task-61 - Render-readable-equipped-weapons-in-player-hands.md
priority: medium
ordinal: 29000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make the procedural player model visibly hold the selected weapon instead of showing only a raised hand. The in-world player model should render readable arcade-realistic pistol and shotgun props, and a clear held grenade for grenade selection, without changing simulation weapon behavior.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Player render entities carry the selected weapon needed by the procedural model.
- [x] #2 The player model renders distinct, readable held pistol, shotgun, and grenade props at combat camera scale.
- [x] #3 Existing weapon arm pose remains connected and readable after the prop change.
- [x] #4 Focused rendering tests cover selected-weapon model variants and player hand/gun readability.
- [x] #5 Canonical visual docs describe that players carry visible oversized/stylized equipped weapons.
- [x] #6 Local validation passes or any limitation is recorded.
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Player render entities now carry the selected weapon, and player scene signatures include that weapon so the Three.js model refreshes when switching. The procedural player model now renders distinct readable held props: pistol with grip/slide/barrel, shotgun with stock/receiver/pump/long barrel, and a held grenade with pin/lever. Updated visual-language docs and added focused rendering coverage for weapon-specific held props and hand overlap. Verified with focused rendering tests, lint, typecheck, full test suite, git diff whitespace check, and browser desktop/mobile screenshot smoke checks.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
