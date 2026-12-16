---
type: Groma Flow
title: Save a score
groma:
  id: save-a-score
---

Three friends start a match. Only two are there at the end. See whose name appears on the leaderboard and what the game keeps private.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | Three friends start a game. The host tells the room when the run begins. |
| [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | The first host leaves. The new host shares the match table with the two remaining players and sends their names, final wave, kills and time to the room. |
| [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | [Leaderboard](../systems/block-horde/containers/game-site/components/leaderboard.md "leaderboard") | The room checks who sent the score. The site checks the team and whether that many kills were possible. |
| [Leaderboard](../systems/block-horde/containers/game-site/components/leaderboard.md "leaderboard") | [Cloudflare D1](../externals/cloudflare-d1.md "cloudflare-d1") | Save one result with the two players. Keep the 1,000 best games by wave, then kills. An exact tie goes to the earlier finish. |
| [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | [Leaderboard](../systems/block-horde/containers/game-site/components/leaderboard.md "leaderboard") | A friend opens the top 100. They see the new host’s name, two players and the game stats. The other player’s name stays private. |
