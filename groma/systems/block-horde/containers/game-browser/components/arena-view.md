---
type: C4 Component
title: Arena view
status: stable
groma:
  id: arena-view
  parent: game-browser
  code:
    - scanner: typescript
      file: src/render.ts
    - scanner: typescript
      file: src/zombie-art.ts
    - scanner: typescript
      file: src/scenery.ts
    - scanner: typescript
      file: src/loot.ts
      symbol: drawCrates
    - scanner: typescript
      file: src/motion.ts
      symbol: Motion
    - scanner: typescript
      file: src/grenade-effects.ts
  technology: Canvas 2D
  color: yellow
  icon: display
description: Draws the fight around one player.
---

The browser draws the nearby floor, camp, characters, crates and effects. It blends positions between updates. The arena and the Field Guide use the same zombie sprites. The number of frames you see can differ from the 30 game steps a second. In co-op it can draw a fight that another browser is running.
