---
id: TASK-28
title: 'Upgrade game scale, horde pacing, and audiovisual polish'
status: Done
assignee:
  - Codex
created_date: '2026-04-25 21:51'
updated_date: '2026-04-25 22:56'
labels:
  - gameplay
  - rendering
  - audio
  - assets
  - planning
milestone: m-0
dependencies:
  - TASK-26
  - TASK-27
documentation:
  - AGENTS.md
  - docs/stack.md
  - docs/gameplay.md
  - docs/visual-language.md
  - app/game/runtime/local-playable-match.ts
  - app/game/simulation/simulation-core.ts
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - app/game/audio/index.ts
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Coordinate the next Block & Horde gameplay improvement pass across arena scale, enemy pacing, generated visual assets, richer effects, weapon affordances, and proper game audio. The current architecture remains canonical: host-owned simulation state, render-frame presentation mapping into PixiJS, assets through the v1 manifest, and docs as source of truth. Work should be delivered through focused subtasks and committed after each completed task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The improvement pass is decomposed into focused subtasks with explicit dependencies and ownership boundaries.
- [x] #2 Subtasks cover a larger arena, slower base zombies with later faster enemy pressure, upgraded production-grade graphics, proper event-driven sounds, and improved weapons, reticles, and explosions.
- [x] #3 PixiJS helper-library decisions are recorded from current sources before library adoption, including why a library is or is not used.
- [x] #4 Each completed subtask updates relevant tests and docs, passes validation or records limitations, and is committed with its task file.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Complete TASK-28.1 first to record current PixiJS helper-library decisions from primary sources so later implementation tasks do not add dependencies speculatively.
2. Complete TASK-28.2 to enlarge the canonical arena and verify camera/render bounds before changing horde pressure.
3. Complete TASK-28.3 to retune enemy pacing with slower base zombies and a distinct late-wave fast threat.
4. Complete TASK-28.4 to replace placeholder gameplay art with a cohesive generated/runtime asset pass.
5. Complete TASK-28.5 to upgrade audio from synthetic cues to proper asset-backed playback.
6. Complete TASK-28.6 to polish weapon reticles, muzzle/projectile feedback, and explosion presentation after the asset pass.
7. Commit each completed task with its Backlog task file and matching code/docs/tests only.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Current library research from primary sources: @pixi/sound is MIT, supports PixiJS v8 via v6, and integrates with Pixi Assets; pixi-filters is MIT and v6 targets PixiJS v8; @pixi/particle-emitter is MIT but its latest GitHub release line is older and its editor output may need upgradeConfig; Pixi v8 has built-in ParticleContainer/Particle for high-volume lightweight particles, making it the default choice for sparks/debris until declarative emitter configs are clearly needed.

TASK-28.1 completed and committed next: helper-library decisions are now canonical in docs/stack.md. Remaining parent acceptance criterion #4 stays open until all implementation subtasks complete and are committed.

TASK-28.2 completed: the canonical local arena is now larger, with widened/tallened wall bounds, moved entrances, a larger spawn marker, more spread-out crates/barrels, docs updates, local-playable/rendering coverage, and full validation passing.

TASK-28.4 completed: generated project-owned 64 by 64 PNG gameplay sprites for first-playable players, enemies, breakables, pickups, projectiles, effects, and UI markers; updated the Pixi asset manifest, visual docs, attribution, and asset tests. Validation passed for targeted asset/rendering tests, lint, typecheck, full tests, and whitespace checks. Browser screenshot attachment was unavailable from this runtime, with /game still serving HTTP 200 locally.

TASK-28.7 completed: increased player/enemy render scales for readability after the generated sprite pass and reduced canonical enemy movement speeds to zombie 1.45 units/second and brute 1.15 units/second. Validation passed for targeted enemy/rendering tests, lint, typecheck, full tests, and whitespace checks.

TASK-28.3 completed: added canonical runner enemies as late-wave fast pressure after the slower base enemy pass. Runners start in the default wave mix on wave 4, every fourth spawn unless the spawn is already a brute, with distinct simulation stats and warm-tinted render identity. Validation passed for targeted enemy/wave/render/protocol tests, lint, typecheck, full tests, and whitespace checks.

TASK-28.5 completed: replaced runtime oscillator synthesis with committed WAV assets decoded into native WebAudio buffers after user gesture unlock. Added deterministic audio source generation, runtime audio exports, attribution, docs, and tests. Validation passed for targeted audio/runtime tests, lint, typecheck, full tests, and whitespace checks.

TASK-28.6 completed and committed: weapon reticles now have distinct renderer-owned pistol, shotgun, and grenade aim affordances, and explosion events now include bounded debris fragments alongside the core, blast ring, impulse streaks, and camera feedback. Final validation for the improvement pass passed after the last code change: bun test tests/game-rendering.test.ts tests/game-weapons.test.ts; bun run lint; bun run typecheck; bun run test; git diff --check.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the gameplay audiovisual improvement pass across all focused subtasks. The current game now has a larger canonical arena, slower base zombie pacing with late runner pressure, generated project-owned gameplay sprites, asset-backed WebAudio cues, larger readable characters/enemies, distinct weapon aim affordances, and layered bounded explosion presentation. Docs, tests, and task records were updated with each subtask and committed task-by-task.

Final verification after the last implementation change passed: `bun test tests/game-rendering.test.ts tests/game-weapons.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
