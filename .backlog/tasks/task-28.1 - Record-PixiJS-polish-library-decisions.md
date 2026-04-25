---
id: TASK-28.1
title: Record PixiJS polish library decisions
status: To Do
assignee: []
created_date: '2026-04-25 21:51'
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
- [ ] #1 Current-source notes identify which free PixiJS helpers are approved, deferred, or rejected for this project and why.
- [ ] #2 The decision keeps built-in PixiJS features preferred where they are sufficient, and only permits extra dependencies where they remove concrete implementation complexity.
- [ ] #3 Canonical docs are updated with library decisions relevant to rendering/audio polish without adding roadmap language.
- [ ] #4 Focused validation for docs/config passes, including lint/typecheck/tests where applicable or documented limitations.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Task final summary captures changes and verification
<!-- DOD:END -->
