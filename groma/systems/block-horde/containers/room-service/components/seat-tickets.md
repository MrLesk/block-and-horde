---
type: C4 Component
title: Returning players
status: stable
groma:
  id: seat-tickets
  parent: room-service
  code:
    - scanner: typescript
      file: worker/detached.ts
    - scanner: typescript
      file: worker/continuity.ts
  technology: Durable Object storage
  color: violet
  icon: ticket
description: Recognizes a guest after the setup connection closes.
---

A guest can keep playing over a browser link while the room saves a small record for that seat. The guest proves it holds the return ticket when it needs a new connection. A short grace period protects a seat during a reconnect. When the host refreshes, the new host keeps the original character in the game. The returning player uses a private ticket to rejoin as a guest.
