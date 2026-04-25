---
id: TASK-28.1
title: Record PixiJS polish library decisions
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:51'
updated_date: '2026-04-25 21:53'
labels:
  - rendering
  - audio
  - assets
  - research
milestone: m-0
dependencies:
  - TASK-27
references:
  - 'https://github.com/pixijs/sound'
  - 'https://github.com/pixijs/filters'
  - 'https://github.com/pixijs-userland/particle-emitter'
  - 'https://pixijs.com/8.x/guides/components/scene-objects/particle-container'
documentation:
  - AGENTS.md
  - docs/stack.md
  - docs/visual-language.md
  - package.json
parent_task_id: TASK-28
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Evaluate currently viable free PixiJS ecosystem helpers for the audiovisual polish pass and record the canonical decision points before adopting dependencies. Current candidates include Pixi v8 built-in ParticleContainer for high-volume particles, pixi-filters v6 for optional post-processing, @pixi/sound v6 for asset-backed audio playback, and @pixi/particle-emitter only if declarative emitter configs become worth the extra dependency. The output should guide later implementation tasks without adding runtime fallbacks or speculative dependencies.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Current-source notes identify which free PixiJS helpers are approved, deferred, or rejected for this project and why.
- [x] #2 The decision keeps built-in PixiJS features preferred where they are sufficient, and only permits extra dependencies where they remove concrete implementation complexity.
- [x] #3 Canonical docs are updated with library decisions relevant to rendering/audio polish without adding roadmap language.
- [x] #4 Focused validation for docs/config passes, including lint/typecheck/tests where applicable or documented limitations.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add a canonical helper-library decision section to docs/stack.md so rendering/audio implementation tasks have one current source of truth.
2. Keep the section current-state only: no roadmap language, no speculative dependency installation, and no compatibility fallbacks.
3. Capture decisions from primary sources: prefer Pixi v8 built-in ParticleContainer for sparks/debris; approve @pixi/sound v6 for asset-backed audio; approve pixi-filters v6 for selective post-processing; defer @pixi/particle-emitter until declarative emitters provide clear value.
4. Run docs-safe validation: lint, typecheck, unit tests, and whitespace check.
5. Finalize TASK-28.1 and commit the task with the docs change only.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Added the helper-library policy to docs/stack.md. The current stack remains PixiJS-only until extra packages are actually used; approved external helpers are constrained to pixi-filters v6 for selective filters and @pixi/sound v6 for asset-backed audio. PixiJS ParticleContainer/Particle stays the default particle implementation, and @pixi/particle-emitter remains outside the supported stack unless a concrete declarative-emitter need appears.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Recorded the canonical PixiJS polish helper-library decisions in docs/stack.md. The stack now prefers built-in PixiJS ParticleContainer/Particle for high-volume particles, permits pixi-filters v6 for selective PixiJS v8 post-processing, permits @pixi/sound v6 for asset-backed WebAudio playback, and keeps @pixi/particle-emitter out of the supported stack unless a concrete effect needs declarative emitter configuration.

No runtime dependencies were added in this task. The documentation keeps these helpers presentation-only and explicitly blocks them from owning gameplay state, physics, collision, input, wave rules, or multiplayer authority.

Validation passed: bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
