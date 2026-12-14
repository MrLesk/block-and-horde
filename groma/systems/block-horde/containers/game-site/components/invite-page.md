---
type: C4 Component
title: Invite page
status: stable
groma:
  id: invite-page
  parent: game-site
  code:
    - scanner: typescript
      file: src/share.ts
  technology: HTML and Open Graph
  color: pink
  icon: link
description: Takes a friend from a shared link to the right lobby.
---

The six-character code travels with the link. A chat app can read a preview without joining. A player opening the page continues to the game with the room code already filled in.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/share.ts](../../../../../../src/share.ts) | [src/main.ts](../../../../../../src/main.ts) | Opens the lobby | Room code |
