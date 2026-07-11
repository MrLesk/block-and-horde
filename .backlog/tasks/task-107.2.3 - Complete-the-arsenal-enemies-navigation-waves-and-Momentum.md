---
id: TASK-107.2.3
title: Complete the arsenal enemies navigation waves and Momentum
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 01:42'
labels: []
dependencies: []
parent_task_id: TASK-107.2
ordinal: 138000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Implement the remaining eight weapons and tools, Runner, Brute, and Spitter behavior, deterministic grid navigation with blocker attacks, escalating endless waves, pickups for unlocked equipment, Team Momentum chains and every milestone effect, and authoritative caps.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 All ten canonical items execute from centralized definitions with ammo or uses, cooldowns, projectiles, triggers, and damage behavior
- [x] #2 Runner, Brute, and Spitter roles, wave introductions, sealed-layout blocker attacks, and topology-triggered navigation rebuilds are deterministic
- [x] #3 Every Momentum credit, chain, unlock, refill, reinforced barricade, supply, overpressure, and rapid-handling rule is covered by exact-tick tests
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Canonicalize every item, enemy, navigation, wave, and Momentum rule in gameplay, simulation, and protocol docs with centralized fixed-tick balance definitions.
2. Extend the direct simulation contracts and focused components for the full arsenal, enemy roles, charges, navigation topology, endless waves, and Team Momentum without compatibility paths.
3. Implement each weapon/tool and environmental interaction, topology-triggered deterministic routing and blocker attacks, role-specific enemies, capped endless wave spawning, milestone effects, and eligible pickup refills.
4. Add focused exact-tick tests for every action, enemy role, navigation invariant, wave rule, Momentum boundary/milestone/effect, strict JSON+bincode contracts, and deterministic replay.
5. Run Rust formatting/check/tests/clippy, release WASM, full repository validation, and diff/self-review; finalize Backlog and commit locally for independent review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
L2 context brief: reviewed docs/gameplay.md, docs/simulation.md, docs/protocol.md and the direct Bevy World authority, stable registries, fixed-point geometry, inventory, placement, combat/explosion, snapshot, test API, and focused test modules. Follow existing stable-ID/BTree ordering, integer-tick timers, centralized definitions, strict direct serde contracts, chained World systems, and focused MatchAuthority tests. Reuse swept geometry, explosion queue, inventory order, placement validation, deterministic-choice helpers, and exact JSON/bincode roundtrip helpers. Main risks are preserving existing wave-one/revive/defense behavior while adding endless transitions, expressing enemy projectiles without player ownership, and preventing navigation rebuilds from non-topology state; address these with direct contract replacement, an explicit topology-dirty resource, and a test-only wave disable switch.

Implemented centralized direct definitions for all ten items, every enemy role, wave pacing/caps, and all Momentum milestones. Unlocks fill capacity; Remote Charge uses rising fire edges and no-use detonation; active Rapid Handling cooldowns and active reinforced Barricades update on the unlock tick. Added direct projectile and charge snapshot state, generalized deterministic explosions, topology-dirty one-metre BFS navigation, stable sealed-route blocker attacks, ranged Spitter projectiles, and endless capped waves. Validation passed: cargo fmt/check, clippy with warnings denied, 74 Rust tests, release wasm32 build, lint, Nuxt typecheck, 4 app tests, Cloudflare production build/config/dry-run, local Worker smoke, and git diff checks. The only output warnings are the existing Nuxt/Tailwind sourcemap notices and Nitro Wrangler assets override notice.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed the deterministic survival simulation: all ten weapons and tools execute from centralized definitions; Runner, Brute, and Spitter behaviors use topology-driven routing and stable blocker attacks; waves scale endlessly within centralized caps; and Team Momentum applies every exact chain, unlock, refill, reinforcement, overpressure, and cooldown rule. Public JSON/binary contracts now expose direct projectile/charge state and effective weapon values. Verified with 74 Rust tests, strict clippy, release WASM, and the full repository/Cloudflare validation suite.
<!-- SECTION:FINAL_SUMMARY:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Relevant docs updated
- [x] #2 Lint passes or limitation documented
- [x] #3 Typecheck passes or limitation documented
- [x] #4 Tests pass or limitation documented
- [x] #5 Whitespace/diff check passes or limitation documented
- [x] #6 Task final summary captures changes and verification
<!-- DOD:END -->
