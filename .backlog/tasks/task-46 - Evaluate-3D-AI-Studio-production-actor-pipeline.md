---
id: TASK-46
title: Evaluate 3D AI Studio production actor pipeline
status: Done
assignee: []
created_date: '2026-04-30 19:09'
updated_date: '2026-04-30 21:36'
labels:
  - art
  - pipeline
  - ai-3d
  - research
dependencies: []
documentation:
  - docs/visual-language.md
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Use 3D AI Studio as a paid production-pipeline candidate for Block & Horde actor assets. Generate a 3D zombie from a clean original 2D source image, then evaluate remesh, texture, rigging, and animation steps where available. Keep investigation outputs in tmp/art-pipeline/ and record findings in the task rather than canonical docs unless a durable production rule changes.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A clean 2D source image is selected and saved or referenced under tmp/art-pipeline/.
- [x] #2 3D AI Studio image-to-3D settings are inspected before submission and the chosen settings are recorded.
- [x] #3 A generated 3D model is downloaded or otherwise captured, inspected, and previewed from the actual output file.
- [x] #4 Remesh settings are researched before submission and at least one game-oriented remesh attempt is made or a blocker is recorded.
- [x] #5 Texture, rigging, and animation tools are evaluated from the UI/docs and attempted where they fit the zombie actor pipeline, or blockers/unsuitable reasons are recorded.
- [x] #6 All generated outputs and previews are kept under tmp/art-pipeline/ and findings remain in the Backlog task unless the user explicitly asks for canonical docs.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Selected cleaned source inputs under tmp/art-pipeline/: front, left side, back, and mirrored opposite side. Cleaned the cropped views to remove stray neighboring-view slivers before upload.

Inspected 3D AI Studio Image to 3D documentation and model picker before submission. Chosen first run: Tripo P1 - Game Ready (Multi-view), exactly 4 orthographic views, texturing enabled, Ultra texture quality, PBR material maps, face limit left on Auto because the UI warned to set desired face count after generation using remesh/conversion, default orientation, original-image texture alignment. UI showed 75 credits and 60-90 seconds. Submitted generation; visible task ID prefix 680e8ada.

Downloaded first output to tmp/art-pipeline/3daistudio-tripo-p1-multiview-zombie-original.glb and rendered tmp/art-pipeline/3daistudio-tripo-p1-multiview-zombie-original-preview.png from the actual GLB. The raw output is 2.01 MB, one mesh, one primitive, 7,232 vertices, 4,770 triangles, one material, three embedded 4096x4096 JPEG texture images (Color, ORM, NormalGL), no skins, and no animations. Visual preview shows a recognizable blocky humanoid zombie with usable Boxhead-like silhouette and cleaner identity than the earlier chicken-like prototype.

Retopology settings inspected from the generated model: Remesh Model modal, Prism Top selected, GLTF/GLB export selected, Quad Remeshing enabled, Pack UV enabled, Force Symmetry disabled, Flatten Bottom disabled, default 15,000 face limit, 3-credit cost. Submitted one Remesh Prism attempt from the dashboard; credits changed from 3,445 to 3,442 and dashboard showed the remesh task progressing from importing to remeshing.

Downloaded remeshed output to tmp/art-pipeline/3daistudio-prism-remesh-zombie.glb and rendered tmp/art-pipeline/3daistudio-prism-remesh-zombie-preview.png. The remesh output is 1.99 MB, one mesh, one primitive, 9,496 vertices, 11,395 triangles, one material, three embedded textures: 512x512 normal bake JPEG, 2048x2048 base color JPEG, and 1024x1024 PNG. It keeps the same silhouette and looks similar in preview, but increases triangle count and lowers color texture resolution compared with the raw Tripo P1 output.

Inspected 3D AI Studio Rigging & Animation. The page requires GLB input and describes the target as biped T-pose or A-pose. Uploaded the remeshed GLB and ran the free model analysis. The tool reported "Model is riggable!", recommended Biped, and exposed GLB output, v2.0 model version, Biped rig type, and Mixamo rigging method. Submitted one 20-credit GLB rigging run.

Rigging completed successfully. Downloaded rigged output to tmp/art-pipeline/3daistudio-rigged-zombie.glb and rendered tmp/art-pipeline/3daistudio-rigged-zombie-preview.png. The rigged GLB is 2.18 MB, one mesh, one primitive, 9,533 vertices, 11,394 triangles, one skin, 23 joints, 25 nodes, and no baked animation clips.

Attempted the built-in Walk animation retarget from the rigged model. The UI entered Retargeting twice, but the service returned a 500-code retargeting failure with no usable error message and did not deduct the 15 animation credits. No animated GLB was produced. Treat animation retargeting as blocked for this generated/remeshed zombie unless a stricter T/A-pose source or a different rigging method is tested.

Inspected Texture Painter after generation. The current page is the legacy texture painter and advertises Texture AI 2.0 through beta settings. No additional texture pass was submitted because the raw Image-to-3D output already includes Ultra PBR textures, while the remesh pass reduced texture resolution. For this test asset, texture generation quality should be judged from the original Tripo P1 PBR output first.

Conclusion: 3D AI Studio Tripo P1 Game Ready Multi-view is a credible fast path for Boxhead-like blocky actors. The raw GLB is the best runtime candidate from this test because it is lighter and has higher-resolution PBR textures. Prism remesh is useful as a rigging pre-step but not obviously better for runtime rendering. Rigging works on the remeshed GLB. Built-in animation retargeting failed for the Walk clip.
<!-- SECTION:NOTES:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL:BEGIN -->
Completed the 3D AI Studio zombie pipeline evaluation without updating canonical docs. Outputs and previews are under tmp/art-pipeline/. This was an art-pipeline/browser investigation only, so lint, typecheck, and unit tests were not run; no application code was changed.
<!-- SECTION:FINAL:END -->
