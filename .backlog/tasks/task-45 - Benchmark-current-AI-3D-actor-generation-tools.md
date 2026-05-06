---
id: TASK-45
title: Benchmark current AI 3D actor generation tools
status: Done
assignee: []
created_date: '2026-04-30 16:52'
updated_date: '2026-04-30 17:24'
labels:
  - art
  - research
  - pipeline
  - ai-3d
dependencies: []
references:
  - 'https://github.com/microsoft/TRELLIS.2'
  - 'https://github.com/Stability-AI/stable-fast-3d'
  - 'https://docs.meshy.ai/en/api/image-to-3d'
  - 'https://www.tripo3d.ai/api'
  - 'https://hyper3d.ai/'
  - 'https://docs.hitem3d.ai/en/api/api-reference/overview'
  - >-
    https://seed.bytedance.com/en/blog/seed3d-2-0-released-higher-precision-and-greater-usability
  - 'https://huggingface.co/stabilityai/stable-point-aware-3d'
  - 'https://stability.ai/news-updates/stable-point-aware-3d'
  - 'https://stability.ai/news/introducing-stable-fast-3d'
documentation:
  - docs/visual-language.md
  - docs/stack.md
modified_files:
  - docs/visual-language.md
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Run a focused benchmark of current AI image-to-3D options for Block & Horde actor production. Use one clean original zombie concept as the shared input where possible, test locally runnable tools and API-backed services when credentials are available, and judge outputs against the actual browser-game needs: Boxhead-like readability from the oblique camera, commercial viability, GLB pipeline fit, polygon/texture practicality, and repeatability.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A clean original zombie reference image or concept sheet is generated and saved under `tmp/art-pipeline/` as the shared benchmark input.
- [x] #2 At least two accessible generation paths are attempted end-to-end, or blockers are recorded with exact credential, platform, license, or runtime requirements.
- [x] #3 The benchmark records practical findings for TRELLIS.2 proper CUDA path, Stable Fast 3D, Meshy, Tripo, Rodin/Hyper3D, Hitem3D, Seed3D, and any other credible current tool discovered during research, even when some cannot be run locally.
- [x] #4 Successful outputs are saved under `tmp/art-pipeline/` with previews or screenshots sufficient to judge visual quality from a game-art perspective.
- [x] #5 Canonical docs are updated with the recommended AI-assisted 3D production path, including what remains unresolved and what should not be used for committed runtime assets.
- [x] #6 Validation hygiene is recorded: docs validation and any repo lint/typecheck/tests affected by changed files pass, or limitations are documented.
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Generated a clean original zombie benchmark sheet and cropped front/side/back/oblique references under tmp/art-pipeline/. Source benchmark: tmp/art-pipeline/ai3d-zombie-source-sheet.png and tmp/art-pipeline/ai3d-zombie-source-oblique.png.

Attempted TripoSR end-to-end from the same oblique source through the official open model. Output: tmp/art-pipeline/ai3d-triposr-oblique/mesh.glb, 24,599 vertices and 49,132 faces. Preview: tmp/art-pipeline/ai3d-triposr-oblique-preview.png. Finding: fast and locally accessible, but single-image reconstruction is not strong enough for production actors because orientation and invented backside details are unstable.

Attempted TRELLIS.2 end-to-end on the local Mac fallback path with shape-only inference. Output: tmp/art-pipeline/ai3d-trellis-oblique-shape.glb, 851,191 vertices and 1,710,166 triangles. Preview: tmp/art-pipeline/ai3d-trellis-oblique-shape-preview-yup.png. Finding: better Boxhead-like silhouette fidelity than TripoSR, but raw output is too dense and the Mac fallback is not a production-quality proxy for the official Linux CUDA path.

Attempted Stable Fast 3D environment setup and model load. Blocker: Hugging Face gated repo 403 for stabilityai/stable-fast-3d; project account must request/receive access and accept Stability AI terms before local benchmark can run.

Attempted SPAR3D Hugging Face access probe. Blocker: gated repo 403 for stabilityai/stable-point-aware-3d; project account must request/receive access and accept Stability AI terms before local benchmark can run.

API-backed tools Meshy, Tripo API, Hitem3D, Rodin/Hyper3D, and Seed3D were researched from official/current docs but not executed because no project API credentials were available in the environment. These remain benchmark candidates after credentials, account terms, and output rights are recorded.

Hunyuan3D remains excluded from committed production assets unless a separate compatible license is recorded because the public Hunyuan3D 2 license excludes the EU, UK, and South Korea from its territory.

Created tmp/art-pipeline/ai3d-benchmark-contact-sheet.png for side-by-side visual judgment of source, TripoSR, and TRELLIS.2 Mac shape-only output.

Validation passed: bun run lint, bun run typecheck, and bun run test (18 files, 133 tests).

Correction after review: removed tool-by-tool investigation findings from docs/visual-language.md. The canonical doc now only states durable asset-production rules; benchmark-specific outcomes remain in this Backlog task and tmp/art-pipeline artifacts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Benchmarked the current AI 3D actor pipeline with a clean original zombie reference. TripoSR ran locally and exported a GLB, but the visual result is only a rough smoke-test candidate. TRELLIS.2 shape-only ran through the Mac fallback and preserved the blocky silhouette better, but the raw mesh is very dense and the Mac path is not equivalent to the official Linux CUDA production path. Stable Fast 3D and SPAR3D are blocked on Hugging Face gated access. API tools were researched but require project credentials and output-rights records before execution. Canonical docs were kept to durable production rules only; investigation details remain in this task and tmp/art-pipeline artifacts. Validation passed: lint, typecheck, tests.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
