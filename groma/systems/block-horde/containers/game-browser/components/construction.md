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
  technology: Personal supplies
  color: orange
  icon: blocks
description: Uses one matching defense from the builder’s supply.
---

Your area sets aside one defense. For repairs it matches the wall on the square. The area that owns the square checks your reach and the space available. If the action fails, the defense returns to you even if you have moved to another area. Anyone can repair a teammate’s wall. Only its builder can remove it. Only intact walls return to your supply.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/building.ts](../../../../../../src/regions/building.ts) | [src/regions/state.ts](../../../../../../src/regions/state.ts) | Sends the build and the reserved defense | Build request |
