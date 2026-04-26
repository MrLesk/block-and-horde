---
id: TASK-29
title: Add mass-derived projectile knockback
status: Done
assignee:
  - Codex
created_date: '2026-04-26 09:51'
updated_date: '2026-04-26 09:53'
labels:
  - gameplay
  - weapons
  - simulation
dependencies: []
documentation:
  - docs/gameplay.md
  - docs/simulation.md
modified_files:
  - app/game/simulation/simulation-core.ts
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Make weapon projectile knockback derive from projectile mass and speed so bullets shove enemies with exaggerated arcade force while preserving host-owned simulation authority.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Pistol rounds, shotgun pellets, and grenade projectiles derive their knockback impulse from canonical projectile mass and projectile speed values.
- [x] #2 Enemy knockback from projectile hits uses the mass-derived projectile impulse and remains host-authoritative simulation state.
- [x] #3 Focused weapon/enemy tests and canonical gameplay/simulation docs are updated; lint, typecheck, tests, and whitespace checks pass or limitations are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Replace fixed weapon projectile knockback constants with canonical projectile mass values and derive impulse from mass, projectile speed, and a single exaggerated arcade multiplier.
2. Spawn projectiles with the derived impulse so enemy hits and grenade explosions continue through the existing host-authoritative knockback path.
3. Add focused weapon tests for pistol/shotgun/grenade mass-derived impulses and pistol enemy pushback.
4. Update canonical gameplay and simulation docs.
5. Run focused weapon/enemy tests plus lint, typecheck, full tests, and whitespace checks before finalizing.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced fixed weapon projectile knockback values with canonical projectile masses and a single 2.2x arcade multiplier applied to projectile speed. Spawned projectiles still carry `knockbackImpulse`, so enemy hits and grenade explosions continue through the existing host-authoritative knockback path.

Added focused weapon coverage for pistol projectile impulse, light pistol enemy pushback, shotgun pellet impulse, and grenade projectile impulse. Updated gameplay and simulation docs for mass-derived exaggerated knockback. Validation passed: `bun test tests/game-weapons.test.ts tests/game-enemies.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented mass-derived projectile knockback for weapon fire. Pistol rounds, shotgun pellets, and grenade projectiles now derive their spawned `knockbackImpulse` from canonical projectile mass, projectile speed, and a 2.2x arcade exaggeration multiplier. The existing host-authoritative hit and explosion paths consume that impulse, so enemies are shoved by bullets without adding client-side or renderer-owned gameplay authority.

Updated weapon tests for spawned projectile impulses and pistol enemy pushback, and updated canonical gameplay/simulation docs. Verification passed: `bun test tests/game-weapons.test.ts tests/game-enemies.test.ts`, `bun run lint`, `bun run typecheck`, `bun run test`, and `git diff --check`.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
