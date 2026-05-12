---
id: TASK-87
title: Implement the canonical home and unified lobby UI
status: To Do
assignee:
  - Codex
created_date: '2026-05-12 20:30'
updated_date: '2026-05-12 20:52'
labels:
  - frontend
  - ux
  - lobby
  - tests
milestone: m-1
dependencies:
  - TASK-85.2
references:
  - docs/design/pixi-2d-pivot/imagegen/imagegen-ui-direction-board.png
  - docs/design/pixi-2d-pivot/mockups/mockup-home.png
  - docs/design/pixi-2d-pivot/mockups/mockup-unified-lobby.png
documentation:
  - docs/design/pixi-2d-pivot/README.md
  - docs/stack.md
  - docs/gameplay.md
modified_files:
  - app/pages/index.vue
  - app/pages/lobby/host.vue
  - 'app/pages/invite/[roomCode].vue'
  - app/components/lobby
  - tests/public-lobby.test.ts
priority: high
ordinal: 55000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the current canonical public home and lobby UI direction after mockup approval. The home screen uses the reviewed distressed beige/red Block & Horde logo direction, keeps Quick Play as the primary action, and still exposes Host a Room and Join an Invite. Hosts and guests use the same lobby surface; only the host has the Start Game action. The lobby has no ready/not-ready state. Local players are P1-P16 seats controlled from the same computer/browser, not separate online accounts, and occupied local-player seats can be removed. The lobby must make 1-16 local players and more than 100 online players plausible in the same room through compact local slots and a scalable online roster, without exposing WebRTC, signaling, authority, protocol, or other implementation language to players.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The home route follows the reviewed mockup direction: large distressed Block & Horde logo, short player-facing survival copy, primary Quick Play action, Host a Room action, Join an Invite action, and a compact explainer card.
- [ ] #2 Host and guest lobby routes share the same lobby layout and component model; only host-only actions such as Start Game differ from participant actions.
- [ ] #3 The lobby visibly supports 1-16 local players as P1-P16 seats controlled from this computer/browser, with compact occupied and empty local slots, input-device hints, and local-player removal controls for occupied seats.
- [ ] #4 The lobby visibly supports more than 100 online players as remote players from other computers through grouped or virtualized roster behavior, count/search/filter affordances, and clear separation from local P1-P16 seats.
- [ ] #5 Room code, invite, mode, map, difficulty, leave, local-player removal, and host start controls use player-facing language and avoid networking or backend terminology.
- [ ] #6 The lobby does not include ready/not-ready state, ready buttons, mark-as-ready actions, or waiting-for-ready copy.
- [ ] #7 Responsive browser evidence covers home, host lobby, and guest lobby at desktop and mobile widths, including a populated fixture with 16 local players and at least 100 online players.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Mockup references are visual guidance only. The home/lobby contract is defined by this task's acceptance criteria, Definition of Done, and docs/design/pixi-2d-pivot/README.md; generated image text must not override written requirements.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
- [ ] #7 Browser screenshot evidence is captured for home, host lobby, guest lobby, and dense lobby fixture at relevant viewport sizes.
- [ ] #8 Focused UI tests cover home actions, shared host/guest lobby structure, host-only start visibility, absence of ready/not-ready UI, local-player removal controls, 16 local P1-P16 seats, and 100+ online roster rendering/grouping.
<!-- DOD:END -->
