---
id: TASK-107.5
title: Complete original assets and runtime integration
status: Done
assignee: []
created_date: '2026-07-10 22:50'
updated_date: '2026-07-11 16:14'
labels: []
dependencies: []
parent_task_id: TASK-107
ordinal: 134000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Audit retained project-owned assets, update the runtime manifest, and create original readable assets for the spitter and newly introduced tools using the established asset workflow. Integrate presentation-only audio after user gesture.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Every runtime asset is project-owned or has compatible attribution recorded
- [x] #2 Spitter and all canonical tools have readable combat-scale presentation assets and manifest entries
- [x] #3 Audio and visual effects remain presentation-only and initialize only after browser permission through a user gesture
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Audited the retained project-owned runtime set and added source-local attribution and exact built-in generation prompt records for three new source sheets. Exported eight directional Spitter sprites, all ten canonical tool icons, and the four missing projectile sprites with transparent combat-scale review sheets; registered them and the procedural presentation sounds in the runtime manifest. Bevy now renders production actor, projectile, pickup, and arena-object textures, Vue shows canonical tool icons, and browser audio remains presentation-only and creates no clip before a pointer or keyboard gesture. Validation passes: lint, Nuxt and Worker typechecks, 113 Rust tests, 40 application tests, 10 Durable Object tests, WASM release build, persistent presentation smoke with production textures, Rust formatting, and diff checks.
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
