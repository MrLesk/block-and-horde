---
type: C4 Component
title: Controls and prediction
status: stable
groma:
  id: player-input
  parent: game-browser
  code:
    - scanner: typescript
      file: src/controls.ts
      symbol: Controls
    - scanner: typescript
      file: src/prediction.ts
      symbol: Prediction
    - scanner: typescript
      file: src/input-buffer.ts
      symbol: InputBuffer
  technology: Pointer and keyboard events
  color: yellow
  icon: pointer
description: Shows local movement before a reply arrives.
---

A keyboard, mouse or pair of touch sticks supplies movement and aim. Each new input gets a number. When a reply arrives, the browser starts at the confirmed position and plays the newer inputs again. This can move the character slightly. Health and loot wait for confirmation.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/controls.ts](../../../../../../src/controls.ts) | [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | Submits a move | Numbered input |
