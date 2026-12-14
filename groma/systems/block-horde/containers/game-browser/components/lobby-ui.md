---
type: C4 Component
title: Lobby and match
status: stable
groma:
  id: lobby-ui
  parent: game-browser
  code:
    - scanner: typescript
      file: src/main.ts
    - scanner: typescript
      file: src/art.ts
    - scanner: typescript
      file: src/names.ts
    - scanner: typescript
      file: src/field-guide.ts
      symbol: fieldGuide
  technology: Browser interface
  color: yellow
  icon: home
description: Starts a game, shares the room and shows the right controls.
---

A player can start alone or invite friends by link, code or QR. The host can start the match, skip build time or pause the team. A friend joining mid-wave gets a view of the current fight. Names are optional.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/main.ts](../../../../../../src/main.ts) | [src/room.ts](../../../../../../src/room.ts) | Joins the room | Room code |
| [src/main.ts](../../../../../../src/main.ts) | [src/regions/session.ts](../../../../../../src/regions/session.ts) | Starts the arena | Initial roster |
| [src/main.ts](../../../../../../src/main.ts) | [src/regions/report.ts](../../../../../../src/regions/report.ts) | Displays the area map | Pause menu |
| [src/main.ts](../../../../../../src/main.ts) | [src/audio.ts](../../../../../../src/audio.ts) | Plays music and effects | Local audio events |
