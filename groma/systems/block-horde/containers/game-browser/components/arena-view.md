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
      file: src/charge-effects.ts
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
    - scanner: typescript
      file: src/effects.ts
    - scanner: typescript
      file: src/bite-effects.ts
    - scanner: typescript
      file: src/rescue.ts
    - scanner: typescript
      file: src/minimap.ts
    - scanner: typescript
      file: src/bird-view.ts
    - scanner: typescript
      file: src/bird-map.ts
    - scanner: typescript
      file: src/map-orders.ts
  technology: Canvas 2D
  color: yellow
  icon: display
description: Draws the fight around one player.
---

The browser draws the nearby floor, camp, characters, crates and effects. It blends positions between updates. The arena and the Field Guide use the same zombie sprites. The number of frames you see can differ from the 30 game steps a second. In co-op it can draw a fight that another browser is running.

The minimap shows the whole arena on a smaller copy of the ground. It marks walls, zombies and teammates around the player’s gold triangle. A frame follows the current camera, including when you watch a teammate.

In bird view the map expands to show names, health and recent actions. The player stands still and remains vulnerable. Attack and Defend signals appear in the arena and on both maps for ten seconds.

A red lane shows the path of a Colossus charge. Everyone sees the same landing point. A hit throws the player out of the lane. Stars appear only when a wall stops the giant. They mark three seconds of double damage. A zombie leans in to attack. A bite leaves a claw mark. A Lasher’s pink tentacle arcs over a barricade and flashes at the point of contact. A small arrow points to a fallen friend. During a chain of explosions the game limits the clouds and debris it draws. Every kill still counts.
