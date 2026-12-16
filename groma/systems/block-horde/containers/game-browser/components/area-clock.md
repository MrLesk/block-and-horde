---
type: C4 Component
title: Area clock
status: stable
groma:
  id: area-clock
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/runtime.ts
    - scanner: typescript
      file: src/regions/coordinator.worker.ts
    - scanner: typescript
      file: src/regions/clock.ts
    - scanner: typescript
      file: src/match.ts
  technology: Web Worker at 30 Hz
  color: orange
  icon: timer
description: Runs the fight in one area and prepares nearby views.
---

An area coordinator is the browser with the final say inside one rectangle. Its Web Worker takes 30 steps a second, applies the rules and prepares views for players. The same worker keeps any backups that the room assigns to this browser.

The fight can keep moving while the page is busy. After 12 unsaved records the worker waits for a backup receipt. If the browser blocks workers, the same code runs on the page.

At pause and game over, each area sends one row per player to the host. Someone crossing a border can appear twice. Keeping the highest value of each counter prevents double counting. Everyone gets the final table before the areas close.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | [src/regions/links.ts](../../../../../../src/regions/links.ts) | Routes a message | Binary packets |
| [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | [src/regions/sector.ts](../../../../../../src/regions/sector.ts) | Advances the fight | Fixed step |
| [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | [src/regions/scene.ts](../../../../../../src/regions/scene.ts) | Collects changed tiles | Page records |
| [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | [src/regions/interest.ts](../../../../../../src/regions/interest.ts) | Updates nearby cameras | Confirmed pages |
