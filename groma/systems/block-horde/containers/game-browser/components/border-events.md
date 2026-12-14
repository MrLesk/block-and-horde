---
type: C4 Component
title: Border crossings
status: stable
groma:
  id: border-events
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/state.ts
    - scanner: typescript
      file: src/regions/events.ts
  technology: Ordered transfers and acknowledgements
  color: orange
  icon: queue
description: Transfers a player or action across an area boundary.
---

The old area saves a departure and tells the player’s view where they are heading. Controls wait during the crossing. The receiving area records the arrival and confirms it. Numbered messages let an owner recognize a repeated transfer. Only the browsers involved need this membership update, often called gossip.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/state.ts](../../../../../../src/regions/state.ts) | [src/regions/journal.ts](../../../../../../src/regions/journal.ts) | Records a transfer | Saved action |
| [src/regions/state.ts](../../../../../../src/regions/state.ts) | [src/regions/links.ts](../../../../../../src/regions/links.ts) | Sends a transfer | Ordered messages |
