---
id: TASK-26.5
title: Strengthen weapon identity and aiming affordances
status: Done
assignee:
  - '@Codex'
created_date: '2026-04-25 19:42'
updated_date: '2026-04-25 20:30'
labels:
  - gameplay
  - weapons
  - rendering
  - hud
milestone: m-0
dependencies:
  - TASK-25
  - TASK-26.2
documentation:
  - AGENTS.md
  - docs/gameplay.md
  - docs/visual-language.md
  - docs/protocol.md
  - app/game/simulation/simulation-core.ts
  - app/components/game/runtime/GameRuntimeShell.vue
  - app/components/game/hud/GameHudOverlay.vue
  - tests/game-weapons.test.ts
  - tests/game-runtime.test.ts
  - tests/game-hud.test.ts
parent_task_id: TASK-26
priority: high
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make pistol, shotgun, and grenade feel tactically distinct through canonical behavior and player-facing affordances. Keep weapon authority in the host simulation and use rendering/HUD to communicate selected weapon, cooldown/readiness, spread, recoil, grenade throw arc/fuse, ammo, and pickup value without adding duplicate gameplay logic.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pistol, shotgun, and grenade each have clearer player-facing identity through behavior, render feedback, and HUD/aim affordances while preserving documented weapon roles.
- [x] #2 Shotgun spread/knockback and grenade throw/fuse/blast readability are improved without moving weapon authority out of simulation.
- [x] #3 The local player gets useful selected-weapon and readiness information without exposing implementation internals.
- [x] #4 Focused tests cover weapon state transitions, cooldown/readiness affordances, grenade fuse/throw behavior, and render/HUD mappings.
- [x] #5 Canonical gameplay/visual/protocol docs describe the updated weapon affordances; lint, typecheck, unit tests, browser smoke, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Read AGENTS.md and canonical gameplay/visual/protocol docs before changing weapon behavior or copy.
2. Inspect current weapon simulation, input/runtime, HUD state, render effects, destruction feedback, and audio cue contracts.
3. Improve pistol, shotgun, and grenade identity through host-owned simulation data and presentation mappings without duplicate gameplay logic.
4. Add focused tests for weapon state transitions, readiness/cooldown affordances, grenade fuse/throw readability, render/HUD mappings, and docs.
5. Run targeted tests plus lint, typecheck, full unit tests, `git diff --check`, and local browser/multi-client validation where applicable.

Final implementation kept the original execution plan and added one required protocol/session step: host snapshots and DataChannel `host.snapshot` bodies now include canonical weapon affordance definitions so remote render/HUD consumers do not hard-code weapon constants.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Coordinator started TASK-26.5 after TASK-26.4 passed local targeted verification. TASK-26.6 remains held because revive will depend on the final player/HUD state shape.

Worker F started implementation on the current dirty integration baseline. Read AGENTS.md, Backlog workflow/task details, docs/stack.md, docs/gameplay.md, docs/visual-language.md, and docs/protocol.md. Initial discovery found no conflict markers; target files already include sibling gameplay/render/audio/HUD changes and will be treated as baseline.

Implemented host-authored weapon affordance snapshots, grenade projectile blast radius state, wider/stronger shotgun behavior, local weapon aim cues, in-flight grenade fuse/blast cues, and HUD selected-weapon ammo/readiness copy. Validation passed: focused weapon/render/HUD/protocol/session tests, lint, typecheck, full unit tests, git diff whitespace check, and multi-client smoke against http://127.0.0.1:8787.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Summary:
- Added canonical host-authored weapon affordance data to simulation snapshots and multiplayer host snapshots so render/HUD consumers can use cooldown, spread, fuse, blast, and cue-distance values without duplicating gameplay authority.
- Strengthened shotgun identity with a wider five-pellet spread and stronger knockback, and made grenade projectile blast radius authoritative in projectile state.
- Added local selected-weapon render cues for pistol, shotgun spread, grenade arc/blast area, plus in-flight grenade fuse/blast presentation derived from snapshot state.
- Expanded HUD weapon state to show selected weapon role, ammo in player terms, readiness status, and a readiness bar without exposing ticks or networking internals.
- Updated canonical gameplay, visual language, and protocol docs, plus focused tests and required fixtures for the new projectile/snapshot shape.

Validation:
- `bun run test -- tests/game-weapons.test.ts tests/game-rendering.test.ts tests/game-hud.test.ts tests/game-multiplayer-protocol.test.ts tests/game-multiplayer-session.test.ts`
- `bun run typecheck`
- `bun run lint`
- `bun run test`
- `git diff --check`
- `BLOCK_AND_HORDE_APP_URL=http://127.0.0.1:8787 bun run validate:multi-client`
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
