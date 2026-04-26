---
id: TASK-34
title: Soften camera and remove duplicate weapon reticles
status: Done
assignee:
  - Codex
created_date: '2026-04-26 10:53'
updated_date: '2026-04-26 10:55'
labels:
  - gameplay
  - rendering
  - bug
dependencies: []
references:
  - app/game/rendering/render-frame.ts
  - tests/game-rendering.test.ts
documentation:
  - docs/gameplay.md
  - docs/visual-language.md
modified_files:
  - app/game/rendering/render-frame.ts
  - tests/game-rendering.test.ts
  - docs/gameplay.md
  - docs/visual-language.md
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Tune the local co-op camera slightly wider and make local weapon aim presentation use weapon-specific cues without an extra generic player crosshair when the selected weapon already provides its own aiming marker.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Local co-op camera framing is wider than the current tuned value while still zooming based on active player spread.
- [x] #2 Local players do not render an additional generic crosshair on top of weapon-specific aiming cues.
- [x] #3 Focused rendering tests cover the wider camera tuning and absence of duplicate local weapon crosshairs.
- [x] #4 Canonical gameplay and visual-language docs describe the current camera and aim presentation behavior.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Tune camera constants only: reduce the close-range cap and increase subject padding so local co-op frames wider while keeping active-player spread zoom.
2. Change render-frame local aim generation so local players use weapon-specific aim cue entities and no generic ui:aim crosshair.
3. Add a single pistol endpoint cue back as the pistol-specific local crosshair; keep shotgun/grenade cue sets as their weapon-specific presentation.
4. Update focused rendering tests and canonical gameplay/visual docs, then run focused and full validation before committing TASK-34.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Reduced the local co-op close-range camera cap from 0.92 to 0.82 and increased subject padding from 10x7.2 to 12x8.4 world units. This keeps spread-based camera behavior but frames close/solo play wider.

Removed generic ui:aim reticles for local players. Local players now render only weapon-specific aim cues: pistol endpoint reticle, shotgun spread markers, and grenade arc/landing/blast cues. Non-local players keep the small generic aim marker.

Validation passed: bun test tests/game-rendering.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Softened local co-op camera framing and removed duplicate local crosshairs. The camera still zooms from active player spread, but close/solo play is now capped wider with more subject padding. Local players no longer receive a generic ui:aim marker in addition to selected-weapon cues; pistol uses a single endpoint reticle, shotgun uses spread markers, and grenades use arc/landing/blast cues.

Updated focused rendering tests plus canonical gameplay and visual-language docs. Validation passed: focused rendering tests, lint, typecheck, full test suite, and whitespace check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
