---
id: TASK-107.2.3
title: Complete the arsenal enemies navigation waves and Momentum
status: Done
assignee:
  - '@codex'
created_date: '2026-07-10 23:25'
updated_date: '2026-07-11 09:33'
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
1. Make every active player-built object consume the shared build budget and update placement, destruction, docs, and mixed-kind cap tests.
2. Rebuild topology caches once per change with role-specific clearances, route by enemy kind, and prove Runner-versus-Brute narrow-gap behavior.
3. Make wave mix selection depend only on run seed, wave number, and wave-local spawn index; keep only the three introduction guarantees and add history-independence coverage.
4. Add a fixed ammunition crate to the production arena and prove production destruction and collection refill an unlocked finite weapon.
5. Close arsenal, remote ownership/order, two-fighter unlock, expanded-supply, and Momentum-cap test gaps while preserving strict direct contracts.
6. Run Rust formatting/check/tests/clippy, release WASM, full repository validation, diff/self-review, finalize Backlog, and commit locally for re-review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
L2 context brief: reviewed docs/gameplay.md, docs/simulation.md, docs/protocol.md and the direct Bevy World authority, stable registries, fixed-point geometry, inventory, placement, combat/explosion, snapshot, test API, and focused test modules. Follow existing stable-ID/BTree ordering, integer-tick timers, centralized definitions, strict direct serde contracts, chained World systems, and focused MatchAuthority tests. Reuse swept geometry, explosion queue, inventory order, placement validation, deterministic-choice helpers, and exact JSON/bincode roundtrip helpers. Main risks are preserving existing wave-one/revive/defense behavior while adding endless transitions, expressing enemy projectiles without player ownership, and preventing navigation rebuilds from non-topology state; address these with direct contract replacement, an explicit topology-dirty resource, and a test-only wave disable switch.

Implemented centralized direct definitions for all ten items, every enemy role, wave pacing/caps, and all Momentum milestones. Unlocks fill capacity; Remote Charge uses rising fire edges and no-use detonation; active Rapid Handling cooldowns and active reinforced Barricades update on the unlock tick. Added direct projectile and charge snapshot state, generalized deterministic explosions, topology-dirty one-metre BFS navigation, stable sealed-route blocker attacks, ranged Spitter projectiles, and endless capped waves. Validation passed: cargo fmt/check, clippy with warnings denied, 74 Rust tests, release wasm32 build, lint, Nuxt typecheck, 4 app tests, Cloudflare production build/config/dry-run, local Worker smoke, and git diff checks. The only output warnings are the existing Nuxt/Tailwind sourcemap notices and Nitro Wrangler assets override notice.

Independent specification review reopened the task with required corrections to shared build-budget scope, per-role navigation clearance, wave-local composition seeding, production ammunition availability, remote/grenade/scattergun behavior coverage, and multi-fighter milestone/effect coverage.

Correction pass completed all six specification findings. Every active player-built object now consumes one shared cap; all four tools reject without spending at the limit; destroyed objects release capacity. Navigation caches role/radius clearance grids together on topology changes and preserves open-route movement while proving a Runner-only narrow gap and Brute blocker attack. Wave role choices now depend only on run seed, wave number, and wave-local index, with only wave 2/3/4 index zero guaranteed. The canonical arena has a production Ammunition crate. Grenade, Scattergun, Remote Charge ownership/order, two-fighter unlocks, all Expanded Supplies refill kinds/caps, and the Momentum bonus after chain 25 have direct coverage. Validation passed: strict clippy, release wasm32 build, 81 Rust tests, 4 app tests, lint, Nuxt typecheck, Cloudflare build/config/dry-run, local Worker smoke, formatting, and diff checks.

Final specification follow-up: Spitter beyond-range movement must use body-clear routing when projectile line of sight passes through a gap too narrow for its body, and must attack the first blocker when no body route exists.

Final Spitter follow-up completed. Beyond 7.5 world units, projectile visibility no longer authorizes body movement: direct approach requires body line of sight, otherwise the Spitter follows its role-clearance grid, and a sealed body route falls back to the first blocking destructible structure. Regression coverage proves routing around an open narrow gap without structure damage and stable first-blocker damage when the same projectile-clear gap is sealed. Validation passed with 82 Rust tests, strict clippy, release WASM, 4 app tests, and the full repository/Cloudflare validation suite.

Navigation quality follow-up completed. Blocked goal cells are never traversed or returned through a same-cell shortcut. Reverse flow fields start only from unblocked cells with exact body-clear target sight, and unreachable enemies return no waypoint so stable first-blocker attacks proceed. Flow fields are cached per host tick, topology revision, role/radius, and precise target, with deterministic cache invalidation; allocation-free solid scans and fixed N/E/S/W neighbor arrays remove per-cell allocation. Tests prove touching and same-cell blocked targets attack the wall, 32 same-role enemies share one field per tick, and topology revision invalidates the cache. Validation passed with 84 Rust tests, strict clippy, release WASM, 4 app tests, and the full repository/Cloudflare suite.

Final flow-build cost follow-up: bound exact target LOS seeding to a deterministic radius-two neighborhood, retain cached reverse BFS and blocker fallback, and remove the redundant route-level direct LOS scan.

Bounded flow-seed follow-up completed. Each field now evaluates only the deterministic radius-two target neighborhood, capped at 25 exact body-sight checks, before one reverse BFS over cached occupancy. Route-level duplicate LOS was removed; callers retain the direct-body check. Exact non-overlapping contact is ignored only at the target endpoint, while earlier intersections and target overlap remain blocking. A material-clear blocked-cell escape probe preserves open routes without crossing walls. Tests prove a wall-touching target routes around an open end, attacks when sealed, 32 enemies reuse one field, and every field stays within the candidate bound. Validation passed with 85 Rust tests, strict clippy, release WASM, 4 app tests, and the full repository/Cloudflare suite.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Completed and corrected the deterministic arsenal, four enemy roles, bounded cached body-clear navigation, endless seeded waves, canonical supply drops, and team-wide Momentum progression. Each shared flow field uses at most 25 target-sight checks plus one grid BFS, blocked targets fall back to stable blocker attacks, and all active player-built defenses and charges share the canonical cap. Verified by 85 Rust tests plus strict release and repository/Cloudflare validation.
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
