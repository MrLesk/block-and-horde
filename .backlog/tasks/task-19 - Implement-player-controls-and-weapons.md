---
id: TASK-19
title: Implement player controls and weapons
status: Done
assignee:
  - Codex
created_date: '2026-04-24 20:21'
updated_date: '2026-04-24 22:00'
labels:
  - game
  - controls
  - combat
milestone: m-0
dependencies:
  - TASK-1
  - TASK-6
  - TASK-7
  - TASK-8
documentation:
  - AGENTS.md
  - docs/stack.md
priority: high
ordinal: 8500
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the first playable player-control and weapon behavior on top of the simulation, rendering, and physics foundation. This task owns the player-facing combat controls and weapon outcomes, not enemy wave design or final vertical-slice integration.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A local player can move, aim, fire, and switch or use the first defined weapons according to the gameplay docs.
- [x] #2 Weapon behavior produces simulation state for projectiles, hit detection, damage, recoil or knockback where defined, ammo or cooldown state, and relevant gameplay events.
- [x] #3 The renderer and HUD can display player movement, aiming direction, firing, weapon state, and combat feedback without driving gameplay state.
- [x] #4 Controls are documented in the relevant player-facing or gameplay docs.
- [x] #5 Tests cover input-to-command mapping, weapon state transitions, damage outcomes, and any documented ammo or cooldown rules.
- [x] #6 Lint, typecheck, and tests pass locally or any limitation is recorded in the task final summary.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend runtime input capture in `app/game/runtime/**` to expose player 1 movement, mouse aim point, fire, number-key/wheel weapon switch intents, and same-browser player 2 movement/aim/fire/switch intents when available.
2. Replace simulation input commands with a canonical `switchWeapon` intent, validate command data, and update the runtime shell to queue player 1 and player 2 command data into the host-owned simulation.
3. Add host-simulation weapon state to players: pistol availability, shotgun ammo, grenade uses, selected weapon, cooldown, firing state, and readable snapshot fields for rendering/HUD.
4. Implement weapon firing in `app/game/simulation/**`: pistol rounds, shotgun pellet spread with enemy knockback, grenade throws with delayed/impact explosion, ammo/use consumption, cooldown ticks, projectile registration, hit damage, explosion events, and pickup collection for health/shotgun/grenades/ammo.
5. Keep renderer behavior state-read-only; only add small pure render/event mappings if new weapon state or events need it.
6. Update canonical gameplay/simulation docs with controls precision and first-playable weapon constants.
7. Add focused tests for runtime controls, command validation, weapon state transitions, projectile damage, ammo/uses/cooldowns, pickups, grenade explosions, and render-readable combat feedback.
8. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare`; record results and close Backlog AC/DoD through MCP.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Started TASK-19. Discovery will read AGENTS.md, AGENT-SPAWN-NOTES.md, docs/stack.md, docs/gameplay.md, docs/simulation.md, docs/visual-language.md, existing runtime/simulation/tests, then record the implementation plan before code edits.

Discovery findings: existing runtime only captures combined movement keys; simulation already has projectile registration/collisions, explosion/destruction, firing/currentWeapon placeholders, and render effects for weapon-fired/explosion events. TASK-19 will make weapon constants explicit in canonical docs because existing gameplay docs define weapon roles but not numeric first-playable behavior. User assigned implementation directly and requested no commit, so this recorded plan is the execution plan of record.

Implemented TASK-19 within the recorded plan. Runtime now captures player 1 movement/mouse aim/fire/weapon switching and same-browser player 2 keyboard movement/aim/fire/switching. Simulation now owns weapon inventories, command validation, cooldowns, ammo/uses, pickup collection, projectile spawning, pistol/shotgun/grenade damage, shotgun knockback, grenade explosions, and weapon-fired/pickup/explosion events. Validation completed: `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm validate:cloudflare` all passed; Cloudflare build emitted non-fatal Vite sourcemap/chunk-size warnings.

Post-review docs alignment: updated `docs/protocol.md` so `guest.input.switchWeapon` uses canonical `grenade` singular and `host.event.kind` includes `breakable-destroyed`. Re-ran `pnpm lint`, `pnpm typecheck`, and `pnpm test`; all passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Implemented first-playable player controls and weapons.

Summary:
- Extended runtime input state for player 1 WASD/mouse/fire/wheel/number controls and same-browser player 2 arrows/IJKL/fire/O/P controls.
- Added canonical simulation weapon state for pistol, shotgun, and grenades, including command validation, weapon switching, cooldowns, ammo/uses, pickup grants/refills, projectile spawning, damage, knockback, explosion events, and readable snapshot/HUD state.
- Updated gameplay, simulation, and protocol docs with concrete controls, weapon constants, cooldowns, ammo behavior, canonical `grenade` switch intent, `breakable-destroyed` host events, and simulation ownership.
- Added focused weapon coverage for state transitions, cooldowns, ammo/uses, damage/knockback, grenade explosions, pickups, and invalid commands; updated existing runtime/simulation/physics/rendering tests.

Validation:
- `pnpm lint` passed.
- `pnpm typecheck` passed.
- `pnpm test` passed: 9 files, 44 tests.
- `pnpm validate:cloudflare` passed with non-fatal sourcemap/chunk-size build warnings before the protocol-only follow-up.
- Protocol-only follow-up re-ran `pnpm lint`, `pnpm typecheck`, and `pnpm test`; all passed.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Task final summary captures changes and verification
<!-- DOD:END -->
