---
type: C4 Component
title: Scene changes
status: stable
groma:
  id: scene-changes
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/scene.ts
    - scanner: typescript
      file: src/regions/codec.ts
  technology: Binary updates
  color: blue
  icon: layers
description: Turns a step into a compact record of what changed.
---

A page covers seven by six tiles. A player moving one tile often needs only a small change in a row of numbers. The same visible changes can travel to nearby cameras and to a backup, which also needs the private state to restart.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/scene.ts](../../../../../../src/regions/scene.ts) | [src/regions/journal.ts](../../../../../../src/regions/journal.ts) | Records the step | Numbered changes |
