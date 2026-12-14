---
type: C4 Component
title: Owner election
status: stable
groma:
  id: room-election
  parent: room-service
  code:
    - scanner: typescript
      file: worker/handoff.ts
  technology: WebSocket votes
  color: violet
  icon: flag
description: Picks one browser to take over the room.
---

When the room loses its owner, the others reconnect and report what they have. The service favors current game copies and chooses a successor. It increases the term, a number that makes commands from the previous owner expire. The winner still needs the surviving area records to continue.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [worker/handoff.ts](../../../../../../worker/handoff.ts) | [src/room.ts](../../../../../../src/room.ts) | Announces the owner | WebSocket handoff |
