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
description: Pays for a block with the builder’s own planks.
---

Your area sets aside enough planks for one block. The area that owns the square checks your reach and the space available. It returns any unused planks, even if you have moved to another area. Anyone can pay to repair a teammate’s block. Only its builder can salvage it.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/building.ts](../../../../../../src/regions/building.ts) | [src/regions/state.ts](../../../../../../src/regions/state.ts) | Sends the build and its payment | Build request |
