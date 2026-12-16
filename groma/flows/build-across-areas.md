---
type: Groma Flow
title: Build across areas
groma:
  id: build-across-areas
---

Stand in one area and place a block in the next. The area that owns the target square handles the build, even if it needs planks from elsewhere.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Player](../actors/player.md "player") | [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | Select a barricade and point at a square across the line. |
| [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The area running the player receives the target and checks that it is within reach. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | The game sends the request to the area that owns the square. |
| [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | [Building](../systems/block-horde/containers/game-browser/components/construction.md "construction") | That area checks the square and reserves it so two players cannot build on it at once. |
| [Building](../systems/block-horde/containers/game-browser/components/construction.md "construction") | [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | Spend local planks first. Ask other areas for any missing planks. |
| [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | [Game connections](../systems/block-horde/containers/game-browser/components/area-links.md "area-links") | Number each transfer so a repeated message cannot charge the team twice. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Camera feeds](../systems/block-horde/containers/game-browser/components/camera-feeds.md "camera-feeds") | Confirm the block and show it to nearby players. The neighboring area also needs its position to block movement. |
