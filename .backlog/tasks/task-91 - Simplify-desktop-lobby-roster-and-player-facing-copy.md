---
id: TASK-91
title: Simplify desktop lobby roster and player-facing copy
status: Done
assignee:
  - Codex
created_date: '2026-05-31 10:06'
updated_date: '2026-05-31 10:21'
labels:
  - ui
  - docs
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/design/pixi-2d-pivot/README.md
modified_files:
  - app/components/lobby/LobbyShell.vue
  - tests/public-lobby.test.ts
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/design/pixi-2d-pivot/README.md
priority: medium
ordinal: 59000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Simplify the desktop lobby so players see one room roster instead of separate local and online panels. The lobby should treat same-computer fighters and invite joiners as fighters in the same room, remove unnecessary online-player search/filter controls, and remove static setup metadata such as mode, map, and difficulty from the desktop header. Player-facing copy should use room, invite, fighter, and start-match language rather than internal implementation wording such as unified/local-vs-online distinctions.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The desktop lobby shows all active fighters and open same-computer join slots in one roster/grid rather than separate local and online player areas.
- [x] #2 The lobby no longer exposes search/filter controls for online players; joining is represented through the room invite/code path.
- [x] #3 The header focuses on room code and invite link controls and does not show static Mode, Map, or Difficulty cards.
- [x] #4 Visible lobby copy is player-facing and avoids internal planning terms such as "Unified Lobby" and unnecessary explanations of local vs online implementation details.
- [x] #5 The host-only start action remains available only when the room can start, and guests still see a non-host waiting state.
- [x] #6 Canonical docs are updated so the lobby is described as one roster/grid with invite-based joining rather than separate local and online roster surfaces.
- [x] #7 Relevant tests are updated to assert the simplified lobby surface and forbidden internal/networking terminology remains absent.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Refactor `LobbyShell.vue` to use one unified room roster: active host-computer fighters, invite joiners, and open P1-P16 same-computer slots render in a single card grid.
2. Remove the online roster search/filter/group UI and delete the three explanatory helper-strip statements.
3. Simplify the desktop header to room code and invite link controls only; remove Mode, Map, and Difficulty cards.
4. Keep host-only removal controls for same-computer fighters and keep the host-only start button behavior; guests see a waiting-for-host state.
5. Constrain the lobby shell to the viewport on desktop so the page itself does not scroll; the roster area gets internal scrolling for rooms with more than 16 fighters/slots.
6. Update canonical docs (`docs/gameplay.md`, `docs/visual-language.md`, `docs/design/pixi-2d-pivot/README.md`) to describe the single roster/grid and invite-based joining.
7. Update `tests/public-lobby.test.ts` to assert the simplified surface and removed internal/implementation copy, then run lint, typecheck, and tests before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User clarified that the three helper-strip statements should go away entirely: "Up to 16 local fighters can share keyboard, mouse, and gamepads.", "Online players join from their own computers.", and "More waves. Better loot. Last team standing." Also clarified the UI should not teach local-vs-online categories.

Implemented the approved single-roster desktop lobby. Verified at 1440x900 that `document.scrollingElement.scrollHeight === clientHeight`, while the roster pane has internal overflow for the dense fixture. The first invited players continue after P1-P16 in the same grid. Validation passed: `bun run lint`, `bun run typecheck`, `bun run test`, and `bun run format:check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Simplified the lobby around one room roster: P1-P16 host-computer slots remain stable, invited players continue in the same scrollable grid, and desktop page-level scrolling is prevented. Removed the split local/online panels, online search/filter UI, static Mode/Map/Difficulty header cards, and helper-strip copy. Updated player-facing lobby copy, canonical gameplay/visual docs, and public lobby tests to match the single-roster model.

Validation: `bun run lint`, `bun run typecheck`, `bun run test`, `bun run format:check`. Manual visual check: dense lobby fixture at 1440x900 has no page overflow and roster-only scrolling.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
