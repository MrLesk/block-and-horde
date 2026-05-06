---
id: TASK-50
title: Replace Tripo zombie with from-scratch animated blocky actor
status: Done
assignee:
  - '@Codex'
created_date: '2026-05-05 20:29'
updated_date: '2026-05-05 20:43'
labels:
  - art
  - rendering
  - threejs
  - animation
  - zombie
dependencies:
  - TASK-49
documentation:
  - docs/visual-language.md
  - >-
    .backlog/tasks/task-49 -
    Replace-runtime-zombie-with-Tripo-rigged-GLB-candidate.md
modified_files:
  - app/game/rendering/types.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/three-renderer.ts
  - assets/source/game/ATTRIBUTION.md
  - docs/visual-language.md
  - tests/game-assets.test.ts
  - tests/game-rendering.test.ts
  - >-
    .backlog/tasks/task-50 -
    Replace-Tripo-zombie-with-from-scratch-animated-blocky-actor.md
priority: high
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Replace the current AI-generated Tripo standard zombie path with a lightweight Block & Horde-authored zombie actor built from simple Three.js geometry. The actor should be readable from the current orthographic game camera and support renderer-owned idle, walk, and attack animation states without changing simulation, physics, AI, networking, or brute/runner gameplay rules. This task supersedes the TASK-49 runtime zombie model direction for standard zombies only.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Standard zombie enemies render from a from-scratch lightweight blocky Three.js actor rather than the Tripo GLB asset path.
- [x] #2 The actor has readable separate head, torso, arms, legs, feet, and hostile facing details from the current game camera.
- [x] #3 Renderer-owned idle, walk, and attack presentation states are implemented for the standard zombie and are derived from existing render/simulation data without adding gameplay authority to rendering.
- [x] #4 The Tripo GLB loader/runtime dependency path and standard zombie GLB asset requirement are removed unless still needed by unrelated code.
- [x] #5 Brute and runner rendering remains unchanged except for shared helper code that does not change their gameplay rules.
- [x] #6 Canonical visual-language and attribution docs reflect the from-scratch zombie actor and no longer present the Tripo GLB as the current runtime standard zombie asset.
- [x] #7 Focused rendering/assets tests cover the from-scratch actor path, animation-state selection, and removal of the GLB runtime requirement.
- [x] #8 Local validation passes: targeted rendering/assets tests, lint, typecheck, full unit tests, and whitespace check, or any limitation is explicitly recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Approved plan:
1. Replace the TASK-49 GLB-based standard zombie path in `app/game/rendering/three-renderer.ts` with a renderer-authored blocky zombie group made from lightweight Three.js primitives. Remove `GLTFLoader`, `SkeletonUtils`, model-template loading, GLB normalization, and cloned GLB material handling from the runtime path.
2. Add named zombie body-part groups for torso, head, jaw/face markers, arms, legs, and feet so presentation code can animate the actor without adding simulation authority or new gameplay state.
3. Add renderer-owned zombie animation state derived from existing render data: idle when active/spawning without movement, walk from non-zero enemy velocity, and attack from the existing contact-attack cooldown window/target data. Keep this as visual-only render-entity metadata.
4. Update `sceneObjectSignature`/entity sync so animation state can update every frame without reconstructing the model unnecessarily, while preserving brute and runner procedural rendering behavior.
5. Remove the standard zombie GLB asset requirement and the Vite dependency pre-bundling added only for GLTF/Skeleton utilities. Do not delete unrelated art-pipeline task records or ignored tmp outputs.
6. Update canonical docs and attribution to state the standard zombie is a from-scratch procedural actor, not a Tripo runtime GLB.
7. Replace TASK-49 tests with focused coverage for the procedural zombie mesh, animation-state selection, and absence of a required zombie GLB runtime file. Then run targeted tests, lint, typecheck, full tests, and `git diff --check`.

Context brief: Closest analogs are the existing procedural player/brute/runner models in `app/game/rendering/three-renderer.ts`, frame-derived enemy motion/scale in `app/game/rendering/render-frame.ts`, and rendering tests in `tests/game-rendering.test.ts`. Main risks are accidentally preserving the failed GLB loader path, adding render-driven gameplay state, or changing brute/runner gameplay presentation beyond shared helper structure. Naming follows existing `createEnemyModel`, `applyEntityPresentationState`, `enemyScale`, and render-entity field patterns.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the approved renderer-authored zombie path. Standard zombies now use named primitive Three.js parts and visual-only animation metadata from render-frame. Brute and runner variants are carried as `presentationVariant` so runner rendering remains distinct even when tint changes for damage feedback.

Removed the Tripo/GLB runtime path from active code and docs. `rg` finds no GLB/Tripo runtime references outside the negative asset-manifest test, and `find public/assets/game/v1 -iname '*.glb' -o -iname '*.gltf'` returns no runtime model files.

Validation passed: `bun test tests/game-rendering.test.ts tests/game-assets.test.ts`; `bun run lint`; `bun run typecheck`; `bun run test`; `git diff --check`. Browser visual smoke ran at `http://127.0.0.1:8788/game` with the local Worker; screenshot saved to `tmp/task-50-procedural-zombies.png`. Chrome DevTools connector timed out on remote debugging, so console inspection through that connector was not available.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced the AI-generated Tripo standard zombie runtime direction with a from-scratch procedural Three.js actor. Standard zombies are now built from lightweight named mesh parts for torso, head, jaw, arms, legs, feet, and face markers, with renderer-owned idle, walk, and attack poses derived from existing authoritative enemy snapshot data. The render frame now carries visual-only animation metadata and explicit enemy presentation variants so brute and runner rendering stays separate from standard zombies.

Removed the GLB runtime requirement and updated canonical visual-language/attribution docs to describe the procedural zombie actor. Tests now cover the procedural part structure, animation-state selection, animation posing, brute/runner variant preservation, and the absence of GLB/GLTF runtime asset requirements.

Validation passed: `bun test tests/game-rendering.test.ts tests/game-assets.test.ts`; `bun run lint`; `bun run typecheck`; `bun run test`; `git diff --check`. Browser visual smoke was captured from the local Worker at `tmp/task-50-procedural-zombies.png`; Chrome DevTools console inspection was unavailable because the connector timed out on the remote-debugging prompt.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
