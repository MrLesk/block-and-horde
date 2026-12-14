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
  technology: Cumulative counters
  color: orange
  icon: target
description: Keeps one wave number and shared supply counts.
---

One area combines the totals from the others. It coordinates spawning, planks and the limit on crate drops. The team can spend local shares without contacting it for each plank. New players add pressure to the current wave. Departures affect the next one.
