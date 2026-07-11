---
id: TASK-110
title: Render canonical combat effects and a readable arena boundary
status: Done
assignee: []
created_date: '2026-07-11 22:51'
updated_date: '2026-07-11 23:32'
labels: []
dependencies: []
priority: high
ordinal: 149000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Combat feedback currently renders as flat colored quads: reconcile_effects in game-bevy/src/presentation/browser.rs spawns one Sprite::from_color square per EffectKind. docs/visual-language.md Combat Feedback instead requires weapon-specific muzzle cues, bounded damage flashes, explosion cores/rings/sparks/knockback streaks at the authoritative radius, compact pickup pulses, entrance-based wave cues, and restrained defeat/milestone cues. The registered textures in public/assets/game/v1/effects already cover these treatments. Separately, the arena boundary has no readable wall treatment against the tiled concrete floor spawned in setup_scene; Bevy owns arena boundaries per visual-language.md.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Effect cues derive only from host gameplay events and snapshots, and rendering uses the registered effect textures instead of colored quads
- [x] #2 Weapon fire shows a short weapon-specific muzzle or launch cue oriented along the shooter's aim, including predicted local fire
- [x] #3 Damage shows a bounded flash sized to the affected entity
- [x] #4 Explosions show a brief core, ring sized to the authoritative radius, sparks, and knockback streaks toward affected entities
- [x] #5 Pickups show a compact collection pulse; wave transitions cue at arena entrances instead of a full-screen quad
- [x] #6 The arena boundary reads clearly: wall blocks with corners ring the arena with entrance openings and an inner edge treatment separating them from the floor
- [x] #7 cargo tests, lint, typecheck, and bun run smoke:presentation pass; /tmp/block-and-horde-sixteen-local.png shows the new treatment
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend presentation model cues: EffectKind carries weapon+aim for fire, unit directions toward affected entities for explosions, entrance positions for waves; damage/destruction/defeat diameters bound to the affected entity size; kind-specific lifetimes replace the single 12-tick constant.
2. Replace colored-quad rendering in browser.rs: reconcile_effects spawns textured parts (muzzle-flash, hit-spark, explosion-core, blast-ring, ground-shadow, revive-pulse) per cue via effect_parts/muzzle_parts; animate_effects eases scale/alpha/drift so cores, rings, and sparks clear quickly.
3. Boundary: spawn_boundary rings the arena with wall-block tiles and wall-corner pieces (hazard base facing the floor), leaves 4-unit entrance openings, and lays a dark rim strip inside the wall line so the boundary separates from the concrete floor.
4. Validate: cargo fmt/test native, cargo check wasm32, bun run smoke:presentation, plus a scripted playwright pass that walks to the east wall/corner and detonates an arena drum for screenshots.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
EffectCue now carries weapon+aim for fire cues, normalized affected directions for explosions (capped at 6), entrance positions for waves, and entity-bounded diameters for damage/destruction/defeat; per-kind lifetimes span 9-36 ticks. browser.rs renders cues as textured EffectPart sprites (muzzle-flash, hit-spark, explosion-core, blast-ring, ground-shadow, revive-pulse) with an animate_effects system easing scale/alpha/drift; spawn_boundary rings the arena with wall-block/wall-corner tiles (hazard base inward, ring offset 0.72 to sit flush on the floor edge), 4-unit entrance openings, and a dark rim strip; stray opaque rows above the wall-block/wall-corner art were cleared. No doc changes: visual-language.md already specifies this treatment and the code now matches it.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Replaced colored-quad combat feedback with the canonical textured treatment per docs/visual-language.md (weapon-specific muzzle/launch cues incl. predicted local fire, bounded damage flashes, explosion core/ring/sparks/knockback streaks at the authoritative radius, compact pickup pulses, entrance-based wave cues, distinct down/revive/defeat/milestone cues) and made the arena boundary readable with a flush wall ring, corners, entrance openings, and an inner rim shadow. Verified: cargo fmt/check/test (115 pass), wasm32 check, eslint, nuxt typecheck (+worker), bun run test:app (47) and test:cloudflare (10), bun run smoke:presentation passing with /tmp/block-and-horde-sixteen-local.png free of colored quads, plus staged playwright captures of every cue kind and live drum-explosion/muzzle/boundary screenshots.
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
