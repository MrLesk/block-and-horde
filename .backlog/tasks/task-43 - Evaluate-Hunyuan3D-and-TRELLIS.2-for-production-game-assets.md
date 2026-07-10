---
id: TASK-43
title: Evaluate Hunyuan3D and TRELLIS.2 for production game assets
status: Done
assignee:
  - Codex
created_date: '2026-04-29 21:35'
updated_date: '2026-04-30 06:59'
labels:
  - art
  - research
  - pipeline
dependencies: []
references:
  - 'https://github.com/Tencent-Hunyuan/Hunyuan3D-2'
  - 'https://github.com/microsoft/TRELLIS.2'
documentation:
  - docs/stack.md
  - docs/visual-language.md
modified_files:
  - docs/visual-language.md
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run a focused art-pipeline spike for Block & Horde using the same original blocky zombie reference image as input to Hunyuan3D and TRELLIS.2. The goal is to determine whether either tool can produce usable commercial game assets for the current Three.js oblique camera style without requiring a Blender-heavy workflow. Record local hardware blockers, required cloud/GPU paths, licensing constraints, output formats, and the practical recommendation for the project.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The same source image is used for both Hunyuan3D and TRELLIS.2 attempts, or the task explicitly records why the original source image was unavailable and what substitute was used.
- [x] #2 Each tool is attempted through its official or most credible open implementation path compatible with local constraints.
- [x] #3 The result includes generated GLB/mesh artifacts when generation succeeds, or a concrete blocker with logs when generation cannot run locally.
- [x] #4 The comparison records commercial-use licensing notes, runtime requirements, expected cost or infrastructure implications, and visual suitability for Block & Horde.
- [x] #5 Canonical project documentation is updated with the recommended art-production pipeline and any unresolved questions.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Use a single local substitute image for both tools because the pasted visual reference is not available as a filesystem image to command-line generators.
2. Prefer a clean isolated object input if present; otherwise derive a crop from the current local game screenshot and record the substitute explicitly.
3. Run TRELLIS.2 through shivampkumar/trellis-mac using the official DINOv3-conditioned TRELLIS.2-4B path on MPS, starting with a low-step geometry-only run to confirm local viability.
4. Run Hunyuan3D-2.1 shape generation on MPS with the same input image and export GLB when successful.
5. Record generated artifact paths, blockers/logs, runtime requirements, licensing notes, and visual suitability in the task and docs before finalizing.

6. Extend the TRELLIS.2 test to a small gameplay cast: two playable survivor references and one zombie reference. Generate clean isolated 2D concept inputs with chroma-key background removal, then run official DINOv3 TRELLIS.2 on each asset and save the generated GLB/OBJ outputs under `tmp/art-pipeline/`. Keep this as prototype evidence, not production art.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Initial environment findings on 2026-04-29: local machine is Apple M5 arm64 with 32 GB unified memory and no NVIDIA/CUDA device. Official microsoft/TRELLIS.2 cloned to /Users/alex/projects/TRELLIS.2 but its setup exits with `Error: No supported GPU found`; upstream README requires Linux and an NVIDIA GPU with at least 24 GB VRAM. Official Tencent-Hunyuan/Hunyuan3D-2 and Hunyuan3D-2.1 repos cloned to /Users/alex/projects/Hunyuan3D-2 and /Users/alex/projects/Hunyuan3D-2.1. Hunyuan3D-2.1 shape dependencies installed in /Users/alex/projects/Hunyuan3D-2.1/.venv for possible MPS test; official PBR texture path remains CUDA-heavy. shivampkumar/trellis-mac cloned to /Users/alex/projects/trellis-mac and setup completed with fallback paths; optional Metal backend packages failed because the Xcode Metal Toolchain component is missing, and Hugging Face auth/access is required for gated model downloads. User was instructed to run `cd /Users/alex/projects/trellis-mac && source .venv/bin/activate && hf auth login` and accept access for facebook/dinov3-vitl16-pretrain-lvd1689m and briaai/RMBG-2.0. Commercial note: trellis-mac is MIT but its default RMBG-2.0 dependency is CC BY-NC unless licensed, so production use should avoid or replace that remover.

Follow-up after user completed Hugging Face login: `hf auth whoami` reports user `MrLesk`. Access to briaai/RMBG-2.0 now succeeds. Access to facebook/dinov3-vitl16-pretrain-lvd1689m still returns 403 GatedRepoError: request awaiting review from repo authors. Inspection of /Users/alex/projects/trellis-mac/TRELLIS.2 configs and code shows every TRELLIS.2 image generation stage uses `DinoV3FeatureExtractor` with model_name `facebook/dinov3-vitl16-pretrain-lvd1689m`; it is the conditioning encoder, not optional preprocessing. Proceeding without DINOv3 would require replacing the encoder with a different model such as DINOv2, but that changes the conditioning distribution the TRELLIS.2 weights were trained against and would not be a valid TRELLIS.2 quality comparison. Hunyuan3D-2.1 environment reports `torch 2.11.0` and MPS available; its HF model file list is accessible, so Hunyuan shape testing can proceed independently.

Generated a clean 2D reference with the image generation model and copied it into the project as `tmp/art-pipeline/block-survivor-reference-v2.png`; it is an original blocky survivor concept on a removed magenta chroma-key background. Used that exact file for both Hunyuan3D and TRELLIS.2 attempts.

Hunyuan3D-2.1 attempt: installed missing `timm` in `/Users/alex/projects/Hunyuan3D-2.1/.venv`, loaded `tencent/Hunyuan3D-2.1` on MPS with fp16, ran shape-only generation with 25 inference steps and octree resolution 256. Output saved to `tmp/art-pipeline/block-survivor-hunyuan.glb`; runtime after cached weights was ~852s total, generated mesh has 4,994 vertices and 9,924 faces, 176 KB GLB. Visual/projection inspection shows fragmented disconnected surfaces, not usable as a game character without major cleanup or a different run/input path.

TRELLIS.2 attempt: used `/Users/alex/projects/trellis-mac` with official `microsoft/TRELLIS.2-4B` and DINOv3 conditioning on MPS fallback (`SPARSE_CONV_BACKEND=none`). Ran `generate.py` with pipeline 512, 4 sampler steps, geometry-only export. Output saved to `tmp/art-pipeline/block-survivor-trellis.glb` and `.obj`; pipeline load/download took ~314s, generation ~191s. Mesh has ~962k vertices and 1.94M triangles, 33 MB GLB / 70 MB OBJ. Shape is much more coherent than Hunyuan but far too dense for direct runtime use; it needs decimation/retopo and a higher quality/textured run for final art assessment.

Licensing note from local files and official pages: TRELLIS.2 code/model are MIT, but its default RMBG-2.0 dependency needs separate commercial licensing or replacement. Hunyuan3D-2.1 uses Tencent Hunyuan 3D 2.1 Community License; official license excludes EU, UK, and South Korea from the licensed territory and has a >1M MAU commercial-license trigger, so it is not straightforwardly usable for this Vienna/EU-based project without legal review or a separate Tencent license.

Extended the TRELLIS.2 test to a small cast using clean isolated reference images under `tmp/art-pipeline/`: player 1 (`block-survivor-reference-v2.png`), player 2 (`player-02-reference-v2.png`), basic zombie (`zombie-basic-reference.png`), and brute zombie (`zombie-brute-reference-v2.png`). TRELLIS.2 generated raw shape GLB/OBJ artifacts for all four cast members: `block-survivor-trellis.glb`, `player-02-trellis-shape.glb`, `zombie-basic-trellis-shape.glb`, and `zombie-brute-trellis-shape-lowres.glb`. Preview/contact-sheet artifacts were saved in the same tmp directory, including `trellis-turntable-preview.png` and `trellis-cast-upright-contact-sheet.png`.

Cast test results: player 1 exported at ~962k vertices / 1.94M triangles; player 2 at ~810k vertices / 1.59M triangles; basic zombie at ~511k vertices / 983k triangles; brute zombie required a lower sparse-structure resolution retry and exported at ~543k vertices / 1.15M triangles. The normal texture path failed locally on Apple MPS because of out-of-memory and `SPARSE_CONV_BACKEND=none` sparse-conv fallback errors, so successful cast outputs are shape-only. The meshes become readable after orientation correction but remain dense, untextured, unrigged, and unsuitable as direct runtime assets.

Updated `docs/visual-language.md` with the canonical asset production workflow: image-to-3D output such as TRELLIS.2 is allowed as concept blockout or shape reference, but generated models must be reviewed, oriented, decimated or rebuilt into low-poly topology, assigned project-owned materials, scaled to simulation units, checked in the oblique game camera, and license-cleared before becoming committed runtime assets. Validation passed: `bun run lint`, `bun run typecheck`, `bun run test` (18 files / 132 tests), and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Evaluated Hunyuan3D-2.1 and TRELLIS.2 for Block & Horde production asset generation, including an extended TRELLIS.2 cast test for two players, a basic zombie, and a brute zombie. Hunyuan produced a small but fragmented unusable GLB and carries EU/territory licensing concerns for this project. TRELLIS.2 produced more coherent shape-only GLB/OBJ prototypes under local Apple MPS constraints, but the outputs are raw high-poly meshes requiring orientation, decimation or retopology, project-owned materials/textures, and camera-readability review before runtime use. Canonical docs now state this production workflow and commercial/license requirements. Validation passed: `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
