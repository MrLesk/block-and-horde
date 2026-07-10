---
id: TASK-48
title: Build animated Tripo zombie asset pipeline with 3D AI Studio
status: Done
assignee:
  - Codex
created_date: '2026-05-01 10:52'
updated_date: '2026-05-01 11:17'
labels:
  - art
  - pipeline
  - ai-3d
  - animation
  - zombie
dependencies:
  - TASK-46
  - TASK-47
documentation:
  - .backlog/tasks/task-46 - Evaluate-3D-AI-Studio-production-actor-pipeline.md
  - .backlog/tasks/task-47 - Benchmark-latest-3D-AI-Studio-image-to-3D-models.md
modified_files:
  - tmp/art-pipeline/
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use the Tripo P1 multi-view zombie from the art-pipeline investigation as the source for a production-style Block & Horde zombie actor. Prefer 3D AI Studio tools wherever they produce usable results: remesh, rigging, animation, texture/material cleanup, and downloadable GLB export. Keep this as an art-pipeline task until the asset is visually and technically good enough to integrate into gameplay.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The Tripo P1 multi-view zombie source GLB is copied or referenced as the pipeline input and its baseline stats are recorded.
- [x] #2 3D AI Studio remesh options are tried where available, with output stats and visual previews compared against the raw Tripo source.
- [x] #3 3D AI Studio rigging is tried on the best remesh/source candidate and the resulting skeleton/joint count is inspected.
- [x] #4 Simple zombie movement animation is attempted through 3D AI Studio or its available animation/rig tools, prioritizing idle, walk, attack, hit, and death if available.
- [x] #5 Every generated output is stored under tmp/art-pipeline/, rendered into comparable previews, and evaluated for combat-scale readability from the game camera.
- [x] #6 The final recommendation identifies whether a 3D AI Studio-only pipeline is sufficient, which output should become the runtime candidate, and what manual cleanup remains before game integration.
- [x] #7 No canonical docs are changed unless a durable production decision is explicitly made; validation notes explain why app lint/typecheck/tests are not applicable if only art-pipeline artifacts are generated.
- [x] #8 A fresh Tripo P1 generation with adjusted settings is submitted and compared against the existing TASK-46 Tripo baseline before any runtime recommendation is made.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use the open 3D AI Studio dashboard to locate the Tripo P1 multi-view zombie source and any existing remesh/rigged variants from TASK-46.
2. Export or download the best Tripo source into `tmp/art-pipeline/3daistudio-tripo-animation/` and record baseline stats.
3. Try 3D AI Studio remesh settings on the Tripo source, then compare raw/remeshed outputs by preview, triangle count, vertices, materials, textures, skins, and animations.
4. Try 3D AI Studio rigging on the best candidate and inspect whether the skeleton is usable for chunky arcade movement.
5. Try available 3D AI Studio animation tools for simple zombie states: idle, walk, attack, hit, and death where the UI supports them.
6. Render all successful outputs in a local comparable preview and summarize whether a 3D AI Studio-only pipeline is good enough for game integration.

7. Submit one fresh Tripo P1 run with adjusted settings based on the previous benchmark, then compare it against the TASK-46 Tripo baseline before deciding the source candidate.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Downloaded existing 3D AI Studio Tripo source/remesh/rigged artifacts to `tmp/art-pipeline/3daistudio-tripo-animation/` and extracted baseline stats. Raw Tripo source: 2.01 MB, 4,770 triangles, 7,232 vertices, no skin/animations. Prior remesh: 1.99 MB, 11,395 triangles, no skin/animations. Prior rigged output: 2.18 MB, 11,394 triangles, 1 skin, 23 joints, 0 animations.

Opened the dashboard Rig & Animate action for the raw Tripo source. The UI says it can output Rigged GLB, Walking anim, and Running anim for 15 credits but requires a textured humanoid in T-pose or A-pose. Clicking Start did not create a visible new `/projects/all-generations/` job immediately, so this needs retry/confirmation after the fresh Tripo generation.

Fresh Tripo P1 Game Ready multi-view run submitted as `0a190230` on 2026-05-01. Settings: four cleaned orthographic views in Front/Left/Back/Right slots, Texture Quality Ultra, Material Type PBR, Face Limit 8048, Texture Alignment Geometry, Orientation Align to Image, Optimize Input Images enabled. Visible cost: 75 credits; estimated runtime: 60-90 seconds.

User pointed out dedicated Studio Tools for remesh, rigging, and animation. Continue using the Studio Tools pages directly, not only dashboard model action shortcuts: Remesh Tool, Rigging & Animation, GLB Compression, and viewer/spinner as needed for QA.

Started a dedicated Studio Tools Rigging & Animation job from `tripo-p1-game-ready-source.glb` after the free analysis reported the model as riggable and recommended Biped. Current selected visible path: Prism engine, GLB output, v2.0, Biped, Mixamo-style rigging method.

Downloaded fresh Tripo P1 run `0a190230` as `tripo-p1-fresh-8048-ultra-pbr.glb`. Stats: 2.20 MB, 8,165 triangles, 13,621 vertices, 3 textures/images, no skin/animations. The fresh settings produced a denser asset than the prior Tripo source, not automatically rigged or animated.

Downloaded dedicated Rigging Tool Prism v2/Mixamo GLB as `tripo-source-riggingtool-prism-v2-mixamo.glb`. Stats: 2.16 MB, 4,770 triangles, 7,246 vertices, 1 skin, 23 joints, 0 embedded animations. This is cleaner than the prior dashboard rig because it preserved the original Tripo triangle count.

Attempted Rigging Tool animation retarget for Idle on the dedicated rig. UI returned: `Animation retargeting failed with status: failed`, with no detailed error message, and no credits appear to have been deducted. Need try another animation or rig method before concluding the animation tool is unusable for this source.

Tried Meshy inside the Rigging Tool after Prism retarget failures. The UI exposes Meshy controls but reports `Coming Soon` and disables the start action, so Meshy rigging is not currently usable.

Ran GLB Compression on `tripo-source-riggingtool-prism-v2-mixamo.glb`. Balanced compression reduced the file from 2.16 MB to 265 KB while preserving 4,770 triangles, 1 skin, and 23 joints, but the result requires `KHR_draco_mesh_compression` and `EXT_texture_webp`. Keep it as a delivery experiment, not the default runtime artifact until the runtime explicitly supports those extensions.

Rendered browser previews for source, fresh source, rigged source, fresh default rig, and remesh output. Created `tmp/art-pipeline/3daistudio-tripo-animation/preview-contact-sheet.png` and wrote the investigation recommendation to `tmp/art-pipeline/3daistudio-tripo-animation/comparison.md`.

Validation note: no app code or canonical docs were changed. Lint/typecheck/unit tests are not applicable to this art-pipeline-only investigation; generated GLBs were validated by parsed GLB stats and local Three.js browser previews.

Additional animation detail: Walk retargeting was attempted on the fresh Tripo Prism v2 Default rig and failed with the same `Animation retargeting failed with status: failed` message. This attempt deducted 15 credits.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
TASK-48 completed as an art-pipeline investigation. 3D AI Studio can produce a usable rigged Tripo zombie, with `tripo-source-riggingtool-prism-v2-mixamo.glb` as the best current runtime candidate: 2.16 MB, 4,770 triangles, 1 skin, 23 joints, 0 embedded animations. The fresh Tripo run did not improve visual quality enough to justify the extra triangles, Remesh increased triangle count, Meshy rigging is currently disabled, and 3D AI Studio animation retargeting failed for Idle/Walk on the tested rigs. GLB Compression reduced the best rigged candidate to 265 KB but requires Draco/WebP runtime support. Evidence and recommendation live in `tmp/art-pipeline/3daistudio-tripo-animation/comparison.md`, with preview contact sheet at `tmp/art-pipeline/3daistudio-tripo-animation/preview-contact-sheet.png`. No app lint/typecheck/tests were run because only tmp art-pipeline artifacts and the Backlog task notes changed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
