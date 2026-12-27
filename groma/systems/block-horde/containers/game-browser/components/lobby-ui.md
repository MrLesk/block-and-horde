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
      file: src/survivor-picker.ts
    - scanner: typescript
      file: src/survivors.ts
    - scanner: typescript
      file: src/field-guide.ts
      symbol: fieldGuide
    - scanner: typescript
      file: src/match-link.ts
    - scanner: typescript
      file: src/results.ts
    - scanner: typescript
      file: src/leaderboard.ts
    - scanner: typescript
      file: src/match-board.ts
    - scanner: typescript
      file: src/roles.ts
  technology: Browser interface
  color: yellow
  icon: home
description: Starts a game, shares the room and shows the right controls.
---

A player can start alone or invite friends by link, code or QR. The host can see which guests are ready, start the match or pause the team. Waves follow each other without a break. A reminder tells players to build barricades as the horde approaches. Guests who are still in the lobby can choose Join to enter the current fight. The browser remembers your optional name and survivor choice. The host shares both with teammates. Auto picks a survivor by player number. The host can turn on friendly fire in the pause menu. This lets players hurt each other and lets explosions damage their own walls and characters. A gold crown marks the host. A mint crown marks an area owner. A single gold crown with a mint center means both. The pause and result screens show the team’s kills, blocks built and crates collected. Everyone can sort their own copy. Only a summary goes to the public top 100.

The address changes with each match. Refreshing the same tab can restore a solo game or reclaim a fighter in a live room. The tab keeps the return ticket private. Sending the address to a friend lets them join as a new player.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/main.ts](../../../../../../src/main.ts) | [src/room.ts](../../../../../../src/room.ts) | Joins a room and reports its result | Room code and score |
| [src/main.ts](../../../../../../src/main.ts) | [src/regions/session.ts](../../../../../../src/regions/session.ts) | Starts the arena | Initial roster |
| [src/main.ts](../../../../../../src/main.ts) | [src/regions/report.ts](../../../../../../src/regions/report.ts) | Displays the area map | Pause menu |
| [src/main.ts](../../../../../../src/main.ts) | [src/audio.ts](../../../../../../src/audio.ts) | Plays music and effects | Local audio events |
| [src/leaderboard.ts](../../../../../../src/leaderboard.ts) | [worker/leaderboard.ts](../../../../../../worker/leaderboard.ts) | Reads the rankings or records a solo game | HTTPS |
