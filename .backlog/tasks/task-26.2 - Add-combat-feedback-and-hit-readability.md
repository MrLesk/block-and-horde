---
id: TASK-26.2
title: Add combat feedback and hit readability
status: Done
assignee:
  - Codex
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 19:55'
labels:
  - gameplay
  - rendering
  - feedback
milestone: m-0
dependencies:
  - TASK-25
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/game/rendering/render-frame.ts
  - app/game/rendering/pixi-renderer.ts
  - tests/game-rendering.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Improve the moment-to-moment feel of firing, hits, damage, and impacts through presentation driven by existing simulation snapshots and host events. This task should keep gameplay state authoritative in simulation and add readable transient rendering effects such as muzzle flashes, impact sparks, enemy damage flash, recoil/kick presentation, and explosion/camera feedback where appropriate.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Weapon-fired, projectile impact, enemy-defeated, explosion, pickup, and player-downed moments produce clear transient visual feedback without changing gameplay authority.
- [x] #2 Players, enemies, and breakables provide readable hit or damage feedback while preserving the simulation/render separation.
- [x] #3 Camera or screen feedback is short, bounded, and derived from simulation events; it does not affect simulation state or inputs.
- [x] #4 Focused tests cover render-effect mapping, effect lifetimes, and non-mutating snapshot behavior for the new feedback.
- [x] #5 Canonical visual/protocol docs describe the feedback contract; lint, typecheck, unit tests, browser smoke, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md, Backlog workflow, TASK-26/TASK-26.2, docs/visual-language.md, docs/protocol.md, render-frame/pixi-renderer/types, and focused rendering tests.
2. Keep ownership limited to rendering/effect presentation, focused rendering tests, and visual/protocol docs; do not change simulation authority, enemy behavior, HUD, input, or audio.
3. Extend renderer-owned transient effects from existing host gameplay events for weapon fire, explosions, pickups, player downed, enemy defeated, and breakable destroyed.
4. Derive projectile impact sparks and non-lethal player/enemy/breakable damage flashes from previous/current authoritative snapshots, without mutating snapshots or adding protocol/runtime fallback paths.
5. Apply short bounded presentation feedback in render-frame: muzzle flash, player kick, damage tint/scale, pickup/downed pulses, impact sparks, and event-derived camera feedback.
6. Sync Pixi sprite tint and retain only a cloned previous snapshot for visual delta detection.
7. Add focused rendering tests for event mapping, snapshot-derived impact/damage effects, effect lifetimes, camera bounds, and non-mutating behavior.
8. Update canonical visual/protocol docs, then run targeted rendering tests, lint, typecheck, full unit tests, whitespace check, and browser/multi-client smoke.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Context discovery: render-frame is the presentation boundary that maps simulation snapshots/events into plain render entities, with Pixi only syncing sprite properties. Projectile impact and non-lethal hit feedback are not explicit gameplay events, so the implementation will derive those renderer-owned effects from previous/current snapshots without adding simulation behavior or protocol fallback paths. Existing TASK-25 render-facing changes in render-frame/tests/docs are treated as baseline and will not be reverted.

Validation completed for TASK-26.2: `bun test tests/game-rendering.test.ts` passed 9 tests / 43 assertions; `bun run lint` passed; `bun run typecheck` passed; `bun run test` passed 17 files / 92 tests; `git diff --check` passed. Default dev port 8787 was already in use, so browser validation used `BLOCK_AND_HORDE_NUXT_DEV_PORT=3010 BLOCK_AND_HORDE_DEV_PORT=8790 bun run dev`; `/game` rendered in an isolated headless Chrome screenshot, and `bun run validate:multi-client -- --url http://127.0.0.1:8790 --timeout 45000` passed. The alternate dev server was stopped after validation.

Follow-up guard added after completion: `collectRenderEffectsFromSnapshots` now returns no derived impact/damage effects when there is no previous snapshot, when `matchId` changes, or when `snapshotSeq` is stale/non-monotonic (`snapshot.snapshotSeq <= previousSnapshot.snapshotSeq`). Added focused rendering coverage for reset, repeated, and stale snapshot deltas that would otherwise emit effects. Validation: `bun test tests/game-rendering.test.ts` passed 10 tests / 46 assertions; `bun run lint` passed; `bun run typecheck` passed; `bun run test` passed 17 files / 93 tests; `git diff --check` passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented render-owned combat readability feedback without changing simulation authority. Host gameplay events now map to typed transient render effects for weapon fire, explosions, pickups, player downed, enemy defeated, and breakable destroyed. Previous/current snapshot deltas now add visual-only projectile impact sparks and non-lethal damage flashes for players, enemies, and breakables. Render frames apply bounded muzzle kick, damage tint/scale, effect lifetime fading/scaling, and short camera feedback derived from event effects; Pixi sync resets tint per frame and keeps a cloned prior snapshot only for visual delta detection.

Updated `docs/visual-language.md` and `docs/protocol.md` to describe the combat feedback contract and clarify that derived effects are presentation only. Added focused rendering tests for event mapping, snapshot-derived impact/damage effects, bounded camera feedback, effect expiry, and non-mutating snapshot behavior.

Validation: `bun test tests/game-rendering.test.ts` passed; `bun run lint` passed; `bun run typecheck` passed; `bun run test` passed; `git diff --check` passed; `/game` rendered via isolated headless Chrome on the alternate local Worker port; `bun run validate:multi-client -- --url http://127.0.0.1:8790 --timeout 45000` passed. No blockers remain.

Follow-up: Added a canonical reset/stale snapshot guard to `collectRenderEffectsFromSnapshots` so renderer-owned impact/damage deltas are only derived for the same match with a strictly increasing `snapshotSeq`. Added focused rendering test coverage for match reset, repeated sequence, and stale sequence cases. Follow-up validation passed: targeted rendering tests, lint, typecheck, full unit tests, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
