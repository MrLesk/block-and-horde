---
id: TASK-89
title: Keep lobby local control placeholders stable when players join
status: To Do
assignee:
  - '@Codex'
created_date: '2026-05-13 08:40'
updated_date: '2026-05-14 15:31'
labels:
  - lobby
  - ui
  - tests
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - app/pages/lobby/host.vue
  - app/components/lobby/LobbyShell.vue
  - tests/public-lobby.test.ts
priority: high
ordinal: 57000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fix the host lobby local-seat behavior so using WASD, arrows, mouse, or a gamepad highlights the matching control placeholder instead of always occupying the first open local slot. The first four local boxes remain the canonical WASD, arrows, mouse, and first-gamepad choices; additional gamepads fill the later gamepad placeholders before they use any still-open primary-control placeholder. The lobby should also show valid player sprites after the directional actor asset change.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the host joins with WASD, arrows, mouse, or the first gamepad, the occupied local card appears in the matching first-four lobby position instead of whichever local position is first open.
- [ ] #2 Additional gamepads occupy the later gamepad placeholders before any still-open WASD, arrows, or mouse placeholder is used.
- [ ] #3 Removing a local player reopens that same control placeholder and allows the matching control to highlight it again on rejoin.
- [ ] #4 The lobby local and remote player cards use existing runtime actor image paths so occupied cards do not show broken image placeholders after the directional actor sprite change.
- [ ] #5 Focused tests cover the local control seat selection order, placeholder preservation, remove/rejoin behavior, and current lobby sprite paths.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Task was created during lobby-placeholder triage, then implementation was deferred when TASK-90 actor-facing work took priority. No code changes have been made for TASK-89 yet.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
