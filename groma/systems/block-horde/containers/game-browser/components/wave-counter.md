---
type: C4 Component
title: Team and waves
status: stable
groma:
  id: wave-counter
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/waves.ts
    - scanner: typescript
      file: src/wave-budget.ts
    - scanner: typescript
      file: src/spawn.ts
  technology: Cumulative counters
  color: orange
  icon: target
description: Keeps the areas on the same wave and limits crate drops.
---

One area combines the totals from the others. It divides new zombies among areas and sets the time between crate drops. The horde approaches from 26–32 tiles away at normal speed. If players cover the map, zombies enter from the edges. When the team clears a wave, each area refills its players and starts the next wave immediately. A fast chain of kills can earn extra crates. The areas count pickups so each teammate gets their share of ammo once, even after crossing a border. New players add pressure to the current wave. Departures affect the next one.
