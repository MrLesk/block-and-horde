---
type: C4 Component
title: Area assignments
status: stable
groma:
  id: area-control
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/session.ts
    - scanner: typescript
      file: src/regions/control.ts
    - scanner: typescript
      file: src/regions/thread.ts
    - scanner: typescript
      file: src/regions/thread-protocol.ts
  technology: Numbered messages and leases
  color: violet
  icon: scheduler
description: Starts each area and gives it permission to advance.
---

The room owner sends a numbered plan. Each browser with an area or backup starts a Web Worker while it connects to its teammates. The page passes controls and game messages to the worker. It receives views and outgoing messages in return.

An area needs fresh permission to advance. When a new plan arrives, the page stops the old worker and collects its saved records. Messages from that worker cannot change the new game state.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/session.ts](../../../../../../src/regions/session.ts) | [src/regions/capacity.ts](../../../../../../src/regions/capacity.ts) | Checks available browsers | Timed trials |
| [src/regions/session.ts](../../../../../../src/regions/session.ts) | [src/regions/layout.ts](../../../../../../src/regions/layout.ts) | Assigns the tiles | Numbered layout |
| [src/regions/session.ts](../../../../../../src/regions/session.ts) | [src/regions/links.ts](../../../../../../src/regions/links.ts) | Prepares game connections | WebRTC negotiation |
| [src/regions/thread.ts](../../../../../../src/regions/thread.ts) | [src/regions/coordinator.worker.ts](../../../../../../src/regions/coordinator.worker.ts) | Starts the area clock | Browser messages |
| [src/regions/session.ts](../../../../../../src/regions/session.ts) | [src/regions/report.ts](../../../../../../src/regions/report.ts) | Collects area data | On-demand survey |
| [src/regions/session.ts](../../../../../../src/regions/session.ts) | [src/regions/recovery.ts](../../../../../../src/regions/recovery.ts) | Requests surviving copies | Recovery round |
