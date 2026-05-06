---
id: TASK-65
title: Prototype stylized explosive barrel model
status: Done
assignee: []
created_date: '2026-05-06 20:51'
updated_date: '2026-05-06 20:57'
labels: []
dependencies: []
documentation:
  - docs/visual-language.md
  - docs/stack.md
modified_files:
  - app/game/rendering/three-renderer.ts
priority: medium
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the current procedural explosive barrel presentation with a first-pass from-scratch stylized model. Do not use the existing 2D barrel asset as visual reference. Keep the change scoped to the runtime Three.js barrel model and leave crate, debris, and asset files untouched.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The barrel reads clearly as an explosive prop at combat zoom.
- [x] #2 The implementation updates the procedural Three.js barrel model only.
- [x] #3 Crate, debris, simulation, and runtime asset files are not changed for this pass.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Keep the change scoped to `app/game/rendering/three-renderer.ts`.
2. Replace only `createBarrelModel()` with a from-scratch stylized explosive-barrel mesh.
3. Verify with rendering tests, full lint/typecheck/unit tests, and a local `/game` screenshot.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented a first-pass procedural barrel without referencing the existing 2D barrel asset: squat red cylinder, heavy dark bands/ribs, raised top cap, and front hazard marker. Crate, debris, simulation, and runtime asset files were left unchanged. No docs were changed because this remains within the existing canonical visual-language and Three.js-renderer direction.

After screenshot review, changed the top cap from pale metal to a yellow warning cap with a small dark fuse cap so the barrel reads more clearly from the top-down camera. Reran targeted rendering tests plus lint, typecheck, and full unit tests.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Replaced the procedural explosive barrel model with a first-pass stylized arcade barrel built from Three.js primitives.
- Added a squat red body, heavy dark bands/ribs, yellow top warning cap, small dark fuse cap, and front hazard marker.
- Kept the change scoped to `app/game/rendering/three-renderer.ts`; crate, debris, simulation, and asset files were not changed.

Verification:
- `bun test tests/game-rendering.test.ts`
- `bun run lint`
- `bun run typecheck`
- `bun run test`
- Manual screenshot check at `http://127.0.0.1:8788/game` after starting a local run.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
