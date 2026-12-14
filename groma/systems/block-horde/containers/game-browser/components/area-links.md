---
type: C4 Component
title: Game connections
status: stable
groma:
  id: area-links
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/links.ts
    - scanner: typescript
      file: src/regions/room-frame.ts
    - scanner: typescript
      file: src/wire.ts
  technology: Ordered WebRTC data channels
  color: blue
  icon: route
description: Moves controls, saved changes and views between players.
---

One area reuses the room links. When the map splits, a regular player connects to one browser serving their view. Area owners also connect to neighbors and backups. Beyond 12 coordinators a grid of rows and columns keeps distant areas within two hops under normal conditions.

A relay can carry a player’s traffic when a direct route fails. The relay forwards data without deciding what happened.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Game connections](area-links.md "area-links") | [Cloudflare Realtime](../../../../../externals/cloudflare-realtime.md "cloudflare-realtime") | Connects a viewer | STUN and TURN |
| [src/regions/links.ts](../../../../../../src/regions/links.ts) | [src/regions/runtime.ts](../../../../../../src/regions/runtime.ts) | Delivers actions | WebRTC data channel |
