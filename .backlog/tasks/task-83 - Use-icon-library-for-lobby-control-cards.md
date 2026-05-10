---
id: TASK-83
title: Use icon library for lobby control cards
status: Done
assignee:
  - Codex
created_date: '2026-05-10 16:29'
updated_date: '2026-05-10 16:32'
labels:
  - lobby
  - ui
dependencies: []
documentation:
  - docs/visual-language.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - bun.lock
  - docs/visual-language.md
  - package.json
  - tests/public-lobby.test.ts
priority: medium
ordinal: 53000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Bring the lobby control and invite cards closer to the approved mockup by replacing hand-drawn inline control icons with a maintained Vue icon library while preserving the existing player-facing lobby flow and compact roster layout.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The lobby uses a Vue-compatible icon library for mouse, joystick/gamepad, globe/invite, and arrow control glyphs.
- [x] #2 The control cards remain visually close to the mockup with compact square cards, keycap-style keyboard labels, and large readable control icons.
- [x] #3 The icon dependency is recorded in package metadata and lockfile.
- [x] #4 Public lobby tests cover the icon-library usage at the source level.
- [x] #5 Lint, typecheck, and tests pass or any limitation is documented.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a Vue-compatible icon dependency using lucide-vue-next.
2. Import the specific lobby icons in LobbyShell.vue and replace inline SVGs for arrows, mouse, gamepad/joystick, and invite/globe while preserving keycap-style labels for keyboard controls.
3. Tune the control-card icon sizing and alignment so the square cards stay compact and closer to the mockup.
4. Update public lobby source tests to assert the icon-library import and key icon usage.
5. Run lint, typecheck, and tests; then finalize the task, commit, and push only the files for this task.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added lucide-vue-next and replaced lobby inline SVG control glyphs with Lucide Vue components for arrows, mouse, gamepad, and globe/invite. Kept WASD and Shift labels as square keycaps to match the mockup. Validation passed: bunx vitest run tests/public-lobby.test.ts; bun run lint; bun run typecheck; bunx vitest run; bun run test. Existing dev server on http://127.0.0.1:8787 returned 200 for /lobby/host.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added lucide-vue-next as the lobby icon library and swapped the lobby control-card inline SVGs for Lucide Vue components. The keyboard cards keep their square keycap labels, while arrow, mouse, gamepad, and globe/invite glyphs now come from the shared icon set so the lobby reads closer to the mockup and is easier to keep consistent.

Updated visual-language docs to record the icon-library glyph rule and tightened public lobby source tests to assert the Lucide component usage.

Validation passed: bunx vitest run tests/public-lobby.test.ts; bun run lint; bun run typecheck; bunx vitest run; bun run test. Existing dev server returned 200 for http://127.0.0.1:8787/lobby/host.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
