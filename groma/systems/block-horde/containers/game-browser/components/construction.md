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
description: Checks a single square and pays for a block from the shared supply.
---

The preview snaps to one square. Its owner checks the distance and available space, then holds that square while it collects the planks. If a player builds across an area boundary, only the target area approves the block. Nearby areas receive its location so they can stop movement through it.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/building.ts](../../../../../../src/regions/building.ts) | [src/regions/state.ts](../../../../../../src/regions/state.ts) | Reserves the target tile | Build request |
