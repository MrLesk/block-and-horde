---
id: TASK-76
title: 'Improve pickup, grenade, and weapon prop readability'
status: Done
assignee: []
created_date: '2026-05-10 13:10'
updated_date: '2026-05-10 13:17'
labels:
  - rendering
  - props
  - readability
dependencies: []
modified_files:
  - app/game/rendering/three-renderer.ts
  - tests/game-rendering.test.ts
  - docs/visual-language.md
priority: medium
ordinal: 42000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve the current procedural prop visuals that are hard to identify at combat zoom. Scope is renderer-authored visual readability only: ammo pickup, shotgun pickup, grenade pickup, thrown grenade, held grenade, and compact weapon/HUD indicators. Do not change simulation, pickup behavior, projectile behavior, collision, damage, ammo values, or authoritative state.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Ammo pickup reads as ammunition or an ammo crate at normal combat zoom, not just a generic yellow box.
- [x] #2 Shotgun pickup reads as a weapon pickup at normal combat zoom, with a clearer shotgun silhouette.
- [x] #3 Grenade pickup and thrown grenade read as grenades at normal combat zoom, with stronger fuse/pin/lever or silhouette language.
- [x] #4 Held grenade and compact weapon indicators remain visually distinct from pickups and projectiles while preserving their current UI role.
- [x] #5 A refreshed preview sheet or equivalent visual artifact shows the improved props side by side for review.
- [x] #6 Focused rendering tests cover the changed meshes or signatures where appropriate, and existing gameplay behavior remains unchanged.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Split the visual-only work into two renderer ownership slices: pickup loot meshes and grenade/weapon affordance meshes.
2. Keep simulation, physics, pickup behavior, projectile behavior, asset aliases, and runtime state unchanged.
3. Integrate worker changes in app/game/rendering/three-renderer.ts and focused expectations in tests/game-rendering.test.ts.
4. Regenerate the prop preview sheet from createEntityGroup() for review.
5. Validate with focused rendering tests, lint, typecheck, full test suite, and diff whitespace check.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Parallel split used for implementation: Darwin handled pickup loot readability, Wegener handled held/thrown/indicator grenade affordances, and Leibniz provided a read-only renderer/test QA map. Wegener committed and pushed the grenade slice as 91442a4 on main. The remaining local changes add Darwin's pickup slice plus the canonical visual-language note.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Improved the hard-to-read prop visuals without changing gameplay authority. Ammo pickups now include visible rounds and crate stripes, shotgun pickups use a clearer weapon silhouette, grenade pickups show two grenades with pin/lever details, and the previously committed grenade slice improves held grenades, thrown grenades, and grenade weapon indicators with clearer cap/pin/lever/fuse language. Regenerated the prop preview sheet at tmp/prop-preview-sheet-task-76.png for review and updated docs/visual-language.md to capture the current visual rule. Validation passed: `bun test tests/game-rendering.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
