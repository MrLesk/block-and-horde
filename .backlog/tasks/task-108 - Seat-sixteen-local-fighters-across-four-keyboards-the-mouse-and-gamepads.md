---
id: TASK-108
title: 'Seat sixteen local fighters across four keyboards, the mouse, and gamepads'
status: Done
assignee: []
created_date: '2026-07-11 22:04'
updated_date: '2026-07-11 22:31'
labels: []
dependencies: []
ordinal: 148000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the single keyboard-mouse-touch primary fighter with claimable per-device control schemes so one computer seats up to sixteen local fighters in any combination: four keyboard layouts, one mouse fighter, one touch fighter, and gamepads.

Keyboard layouts move in eight 45-degree directions and aim where they move: Keyboard 1 is WASD with Left Shift fire, Keyboard 2 is IJKL with H fire, Keyboard 3 is the arrow keys with Right Shift fire, Keyboard 4 is Numpad 8/4/5/6 with Numpad 0 fire. The mouse fighter aims at the cursor with full 360-degree movement toward the cursor while the right button is held and fires with the left button.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A local ready room starts with no fighters and seats up to sixteen by claiming controls: each keyboard layout joins by its fire key, the mouse by clicking its slot, touch by tapping its slot, and gamepads by any button press
- [x] #2 Keyboard fighters move on 45-degree combinations and their aim follows the movement direction, retaining the last direction when idle
- [x] #3 The mouse fighter aims at the cursor in world space, moves toward the cursor while the right mouse button is held, and fires with the left button
- [x] #4 Each control scheme has its own weapon-switch inputs and every claimed fighter can be removed from the ready room
- [x] #5 The online host lobby claims local fighters with the same model and guests keep one fighter driven by their own keyboard, mouse, or touch controls
- [x] #6 Canonical docs describe the new local-controls model
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace the single keyboard-touch fighter with claimable control schemes in the runtime contracts, input hub, and roster.
2. Resolve the mouse fighter's cursor against the presentation camera frame and latest snapshot positions in local and online sessions.
3. Share one claim-slot component between the local ready room and the online host lobby.
4. Cover the model with unit tests and rewrite the Chromium smoke around claiming, the four keyboard layouts, the mouse fighter, and touch.
5. Update docs/gameplay.md local controls and render the canonical arena floor tiles in Bevy.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Control schemes: keyboard-1 (WASD + Left Shift, Q/E, digits 1-0), keyboard-2 (IJKL + H, U/O), keyboard-3 (arrows + Right Shift, Comma/Period), keyboard-4 (Numpad 8456 + 0, 7/9), mouse (cursor aim, right-button follow, left-button fire, wheel), touch, and gamepads; local rosters start empty and seat up to sixteen. Online guests keep one fighter on a combined keyboard-mouse-touch scheme. Keyboard aim follows movement with last-direction retention; mouse aim resolves cursor to world space through presentationDiagnostics camera frame plus snapshot fighter positions. Bevy now tiles the registered arena floor textures with grid-aligned worn/cracked/scorched accents instead of a flat near-black quad.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
One computer now seats up to sixteen local fighters in any combination of four keyboard layouts, one mouse fighter, one touch fighter, and gamepads. Rosters start empty and claim per control: keyboard layouts join by their fire key or slot click (Keyboard 1 WASD + Left Shift, Keyboard 2 IJKL + H, Keyboard 3 arrows + Right Shift, Keyboard 4 Numpad 8456 + 0), the mouse joins by clicking its slot, touch by tapping its slot, gamepads by any button press; every claimed slot is removable. Keyboard fighters move on 45-degree key combinations and aim where they move with last-direction retention; the mouse fighter aims at the cursor in world space (camera frame + snapshot position), moves toward the cursor at full speed while the right button is held, and fires with the left button. The online host lobby shares the same claim slots, and guests keep one fighter on the combined keyboard-mouse-touch scheme. Bevy now tiles the registered concrete floor textures with grid-aligned accents in place of the near-black backdrop. docs/gameplay.md Local Controls rewritten. Verified: eslint, nuxt typecheck, worker tsc, vitest app suite (47), Cloudflare worker tests, cargo fmt/check/test, and the Chromium presentation smoke covering empty-roster claiming, solo keyboard play, sixteen fighters (keyboard + mouse + 14 pads), per-scheme movement/aim/fire/switch assertions, gamepad disconnect handling, and the touch fighter on mobile.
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
