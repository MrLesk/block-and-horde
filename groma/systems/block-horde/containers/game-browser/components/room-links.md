---
type: C4 Component
title: Room connections
status: stable
groma:
  id: room-links
  parent: game-browser
  code:
    - scanner: typescript
      file: src/room.ts
    - scanner: typescript
      file: src/connection.ts
    - scanner: typescript
      file: src/fanout.ts
    - scanner: typescript
      file: src/session.ts
    - scanner: typescript
      file: src/heartbeat.ts
      symbol: Heartbeat
    - scanner: typescript
      file: src/version.ts
      symbol: GAME_VERSION
  technology: WebRTC and WebSocket
  color: blue
  icon: network
description: Keeps the group together while the map changes.
---

The owner opens direct links to guests. A helper can introduce more people through its own connection. Guests check in over these links after leaving the setup socket. When an owner goes missing they can return to the service for an election.

The owner’s permission lasts 7.5 seconds after its last confirmed check. A disconnected browser has to stop before its replacement can take over.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/room.ts](../../../../../../src/room.ts) | [cloudflare.config.ts](../../../../../../cloudflare.config.ts) | Requests a seat | WebSocket upgrade |
| [Room connections](room-links.md "room-links") | [Cloudflare Realtime](../../../../../externals/cloudflare-realtime.md "cloudflare-realtime") | Finds a route | STUN and TURN |
| [src/room.ts](../../../../../../src/room.ts) | [src/regions/session.ts](../../../../../../src/regions/session.ts) | Reports membership changes | Room messages |
| [src/room.ts](../../../../../../src/room.ts) | [worker/index.ts](../../../../../../worker/index.ts) | Sends the start and final score | Host WebSocket |
