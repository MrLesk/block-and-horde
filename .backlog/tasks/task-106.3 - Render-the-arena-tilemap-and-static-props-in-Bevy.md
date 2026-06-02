---
id: TASK-106.3
title: Render the arena tilemap and static props in Bevy
status: To Do
assignee: []
created_date: '2026-06-02 19:00'
updated_date: '2026-06-02 19:01'
labels:
  - bevy
  - renderer
  - arena
  - assets
dependencies:
  - TASK-106.2
documentation:
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
modified_files:
  - game-bevy/
  - app/game/assets/
  - app/game/bevy-core/
  - tests/
  - docs/visual-language.md
  - docs/gameplay.md
  - docs/simulation.md
parent_task_id: TASK-106
priority: high
ordinal: 125000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Port the existing arena presentation work into the Bevy-rendered path. The arena should use the committed terrain tile variants, wall blocks, corner blocks, entrance/door markers, spawn marker, floor decals, crates, barrels, buildable walls, and placed barrels as Bevy-rendered 2D assets while preserving Bevy-owned gameplay collision and authoritative arena object state. Terrain remains presentation-only unless a future canonical gameplay rule says otherwise.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The Bevy-rendered path displays a deterministic multi-tile arena floor using the committed terrain variants without creating terrain collision, movement cost, cover, or damage rules.
- [ ] #2 Static arena walls, corners, entrance/door markers, spawn marker, crates, barrels, buildable walls, and placed barrels use committed project-owned PNG assets with correct layering, scale, and transparent edges.
- [ ] #3 Bevy-owned arena object snapshots determine dynamic prop/buildable placement; presentation does not invent, remove, or mutate gameplay objects.
- [ ] #4 Zombies can still enter through arena entrances, and the visual door/entrance markers match the playable wall gaps.
- [ ] #5 Focused tests or browser smoke evidence cover deterministic tile selection, static prop rendering, and absence of gameplay-state mutation from presentation.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Relevant docs updated
- [ ] #2 Lint passes or limitation documented
- [ ] #3 Typecheck passes or limitation documented
- [ ] #4 Tests pass or limitation documented
- [ ] #5 Whitespace/diff check passes or limitation documented
- [ ] #6 Task final summary captures changes and verification
<!-- DOD:END -->
