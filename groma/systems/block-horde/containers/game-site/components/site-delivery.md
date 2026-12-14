---
type: C4 Component
title: Site delivery
status: stable
groma:
  id: site-delivery
  parent: game-site
  code:
    - scanner: typescript
      file: cloudflare.config.ts
    - scanner: typescript
      file: wrangler.config.ts
  technology: HTTPS and Cloudflare Workers
  color: pink
  icon: cdn
description: Serves the game and directs requests to the right room.
---

The game opens as a single page with its own graphics, fonts and sounds. A room request goes to a Worker. It checks the website origin, code and connection limits before opening the room’s live connection.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [cloudflare.config.ts](../../../../../../cloudflare.config.ts) | [src/main.ts](../../../../../../src/main.ts) | Delivers the game | Static HTML |
| [cloudflare.config.ts](../../../../../../cloudflare.config.ts) | [worker/index.ts](../../../../../../worker/index.ts) | Selects the room | Durable Object binding |
