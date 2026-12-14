---
type: C4 Component
title: Room directory
status: stable
groma:
  id: room-directory
  parent: room-service
  code:
    - scanner: typescript
      file: worker/index.ts
      symbol: SignalRoom
  technology: WebSockets
  color: violet
  icon: directory
description: Connects one room’s browsers and checks the owner is still there.
---

The owner keeps a WebSocket open, a live connection to the service. Guests exchange setup messages here and can disconnect after securing a seat. A short check about every two seconds renews the owner’s permission to run the room. A failed direct connection can trigger a request for temporary relay access.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [worker/index.ts](../../../../../../worker/index.ts) | [worker/detached.ts](../../../../../../worker/detached.ts) | Remembers a seat | Return ticket |
| [worker/index.ts](../../../../../../worker/index.ts) | [src/room.ts](../../../../../../src/room.ts) | Introduces the players | WebSocket messages |
| [Room directory](room-directory.md "room-directory") | [Cloudflare Realtime](../../../../../externals/cloudflare-realtime.md "cloudflare-realtime") | Requests relay access | Temporary credentials |
| [worker/index.ts](../../../../../../worker/index.ts) | [worker/handoff.ts](../../../../../../worker/handoff.ts) | Chooses a successor | Votes and terms |
