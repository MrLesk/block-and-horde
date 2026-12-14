---
type: C4 Component
title: Arena layout
status: stable
groma:
  id: arena-layout
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/layout.ts
    - scanner: typescript
      file: src/areas.ts
    - scanner: typescript
      file: src/area-address.ts
    - scanner: typescript
      file: src/regions/resize.ts
  technology: Weighted cuts and rendezvous hashing
  color: violet
  icon: grid
description: Cuts busy parts of the map and assigns each to a browser.
---

The game aims for one area per eight players after a split, up to 100 areas. The actual count depends on available browsers. Crowded camps get smaller rectangles.

A repeatable score uses the room code, a corner of the rectangle and the player number. Distance reduces a candidate’s score. That is a form of rendezvous hashing. Before changing the cuts, neighbors finish their outstanding transfers.
