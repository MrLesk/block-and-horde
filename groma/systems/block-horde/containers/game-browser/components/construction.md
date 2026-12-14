---
type: C4 Component
title: Building
status: stable
groma:
  id: construction
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/building.ts
  technology: Tile reservations
  color: orange
  icon: blocks
description: Checks a barricade that reaches across two areas.
---

The player sees a preview. The owner checks reach, empty space and available planks. When a wall crosses a line, the other side must also reserve space. Both sides can then account for their part without charging the player twice.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/building.ts](../../../../../../src/regions/building.ts) | [src/regions/state.ts](../../../../../../src/regions/state.ts) | Reserves neighboring tiles | Build request |
