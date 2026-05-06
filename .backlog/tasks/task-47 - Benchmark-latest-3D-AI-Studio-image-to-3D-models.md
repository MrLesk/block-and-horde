---
id: TASK-47
title: Benchmark latest 3D AI Studio image-to-3D models
status: Done
assignee: []
created_date: '2026-04-30 20:04'
updated_date: '2026-04-30 20:46'
labels:
  - art
  - pipeline
  - ai-3d
  - research
  - benchmark
dependencies:
  - TASK-46
documentation:
  - .backlog/tasks/task-46 - Evaluate-3D-AI-Studio-production-actor-pipeline.md
  - tmp/art-pipeline/3daistudio-benchmark/comparison.md
modified_files:
  - tmp/art-pipeline/
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Evaluate the latest visible 3D AI Studio Image-to-3D model families against the same Block & Horde zombie source inputs. Keep this as an art-pipeline investigation: generated files and preview artifacts stay under tmp/art-pipeline/, and findings are recorded in this Backlog task unless the user explicitly asks to promote a durable rule into canonical docs. Use TASK-46 as the baseline for the current Tripo P1 Game Ready multi-view result.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The current latest 3D AI Studio model matrix is recorded before generation, including single-image versus multi-image modes, beta status, view requirements, estimated runtime, and visible credit cost.
- [x] #2 Each approved model run uses the same source input policy: front image for single-image models and the cleaned four-view source set for multi-image models where accepted by the model.
- [x] #3 For each completed generation, the output is downloaded or captured under tmp/art-pipeline/, inspected for file size, vertices, triangles, mesh/material/texture counts, skins, and animations, and rendered into a comparable preview image.
- [x] #4 Failures, unavailable models, coming-soon models, or models blocked by UI constraints are recorded with the exact blocker instead of silently skipped.
- [x] #5 A comparison summary ranks the models for Block & Horde actor production: runtime candidate, high-quality sculpt candidate, remesh/rigging candidate, and rejected/not worth further use.
- [x] #6 No canonical docs are changed unless a durable production decision is explicitly made; task final summary documents validation status and why lint/typecheck/tests are not applicable if no application code changes are made.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Record the exact 3D AI Studio model matrix and credit cost from the current picker.
2. Submit the latest non-Tripo single-image runs using the same cleaned front zombie image.
3. Submit the latest non-Tripo multi-image runs using the same cleaned four-view zombie inputs.
4. Download completed outputs, inspect GLB stats, and render comparable local previews.
5. Rank models for Block & Horde actor production and close the task with validation notes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Benchmark scope confirmed by user: test only 3D AI Studio's latest visible Image-to-3D model versions, excluding Tripo P1 because TASK-46 already covers Tripo P1 Game Ready multi-view. Candidate set from the ImageTo3D picker: Prism 3.1, Hunyuan 3.1 Pro, Meshy 6, Forge Gen-2, Prism Turbo, Trellis 2, Seed3D 1.0 beta, plus latest multi-image variants for Prism 3.1, Hunyuan 3.1 Pro, Meshy 6, and Forge Gen-2. Skip CSM because the picker marks it Coming Soon; skip Prism 3.0/Hunyuan 3.0 because they are not the latest visible versions.

Queued model matrix on 2026-04-30 from 3D AI Studio ImageTo3D v5.66. Shared input policy: single-image runs use `tmp/art-pipeline/ai3d-zombie-source-front-clean.png`; multi-image runs use the cleaned front, left/side, right/opposite-side mirrored, and back PNGs. Excluded Tripo P1 and Tripo P1 multi-view because TASK-46 already covers that baseline. Skipped deprecated Prism 3.0/Hunyuan 3.0 variants and CSM because the UI marks CSM Coming Soon.

Queued single-image runs: Prism 3.1 (`3c91da6a`, Texture Ultra, Mesh Ultra, PBR, visible cost 50); Hunyuan 3.1 Pro (`3efbf97e`, Normal Full Textured Model, visible cost 40); Meshy 6 (`3f566a0e`, Triangle topology, Generate Textures on, PBR on, visible cost 40); Forge Gen-2 (`109aea03`, High quality, PBR, visible cost 35); Prism Turbo (`d576a3d5`, Texture Ultra, PBR, visible cost 30); Trellis 2 (`45c4ced6`, 1536 resolution, textures on, 4096 texture size, visible cost 41, UI warns non-manifold output is possible); Seed3D 1.0 beta (`793faf5c`, Output Type Both/PBR+RGB, visible cost 30).

Queued multi-image runs: Prism 3.1 multi-view (`2eee7f03`, exactly 4 cleaned views, Texture Ultra, Mesh Ultra, PBR, visible cost 55); Hunyuan 3.1 Pro multi-view (`d2152f1a`, 4 cleaned views in Front/Left/Right/Back slots, Normal Full Textured Model, visible cost 45); Meshy 6 multi-image beta (`6a6c2cf7`, 4 cleaned views as images 1-4, Triangle topology, textures on, PBR on, visible cost 45); Forge Gen-2 multi-image (`600aaecb`, 4 cleaned views as images 1-4, High quality, PBR, visible cost 40). Next step is Dashboard download and local GLB/preview inspection when jobs finish.

Correction after checking the Dashboard API: the earlier Trellis 2 (`45c4ced6`) and Seed3D (`793faf5c`) prefixes were not present in `/projects/all-generations/`, so they had not persisted as saved generation records. Re-queued Trellis 2 as `1b5b2e8d` with 1536 resolution, textures enabled, 4096 texture size, visible cost 41. Re-queued Seed3D 1.0 beta as `a89e9377` with Output Type Both (PBR + RGB), visible cost 30.

Seed3D retry submitted after the initial Seed3D run failed with status `Queued(position=0)` and was automatically refunded. Retry task prefix: `c5f148b4`; visible cost: 30 credits; settings: Seed3D 1.0, single front source image, visible Output Type section remained on the default PBR description.

Benchmark completed for all downloadable non-Tripo latest 3D AI Studio Image-to-3D outputs. Downloaded GLBs and rendered comparable previews under `tmp/art-pipeline/3daistudio-benchmark/`. Wrote investigation-only summary to `tmp/art-pipeline/3daistudio-benchmark/comparison.md`; canonical docs intentionally unchanged.

Trellis 2 and Seed3D 1.0 did not produce downloadable artifacts. Trellis 2 retry `1b5b2e8d` briefly appeared in the generation feed at 10% and later disappeared without a model URL. Seed3D retry `c5f148b4` failed with `Queued(position=0)` and refunded credits.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Benchmarked the latest visible 3D AI Studio Image-to-3D model families against the same Block & Horde zombie inputs, excluding Tripo P1 because TASK-46 already covers it as the baseline. Downloaded all successful non-Tripo GLBs, extracted size/triangle/vertex/mesh/material/texture/skin/animation stats, rendered comparable previews, and wrote the investigation summary to `tmp/art-pipeline/3daistudio-benchmark/comparison.md` with the contact sheet at `tmp/art-pipeline/3daistudio-benchmark/preview-contact-sheet.png`.

Result: Tripo P1 multi-view remains the strongest direct runtime source. Forge Gen-2 multi-view is the best non-Tripo source to send through remesh/rig/animation. Prism 3.1 is visually strong but around 1.9M triangles and should only be treated as a sculpt/source model. Hunyuan 3.1 and Meshy 6 are usable as remesh sources but too heavy as-is. Prism Turbo is lightweight but visually weaker. Trellis 2 and Seed3D 1.0 produced no downloadable artifacts; Seed reported `Queued(position=0)` and refunded credits, while Trellis disappeared from the generation feed after showing progress.

Validation: no application code or canonical docs were changed. Lint, typecheck, and unit tests were not run because this task only generated ignored art-pipeline artifacts and Backlog investigation notes.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
