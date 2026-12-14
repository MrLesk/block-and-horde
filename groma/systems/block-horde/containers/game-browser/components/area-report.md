---
type: C4 Component
title: Area report
status: stable
groma:
  id: area-report
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/report.ts
    - scanner: typescript
      file: src/placement-view.ts
  technology: Pause menu and JSON
  color: violet
  icon: chart
description: Shows who runs each rectangle and which copies are current.
---

As room owner, press Shift+F8, pause and select Area map. Each area returns a small report on demand. Pick a rectangle to see the player count, clock and backups. A saved report leaves out the invite code and player names.
