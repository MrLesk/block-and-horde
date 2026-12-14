---
type: Groma Flow
title: Build across areas
groma:
  id: build-across-areas
---

A barricade can straddle two areas. The players see one wall and spend the planks once.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Player](../actors/player.md "player") | [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | Select a barricade, rotate the preview and pick a spot across the line. |
| [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The area responsible for the player receives the request. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | The game checks reach, available planks and the proposed tiles. |
| [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | [Building](../systems/block-horde/containers/game-browser/components/construction.md "construction") | The local side checks its tiles. It cannot reserve the tiles on the other side by itself. |
| [Building](../systems/block-horde/containers/game-browser/components/construction.md "construction") | [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | The other area must agree there is space. It can refuse if another wall got there first. |
| [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | [Game connections](../systems/block-horde/containers/game-browser/components/area-links.md "area-links") | The areas exchange the decision. A repeated message cannot charge the player twice. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Camera feeds](../systems/block-horde/containers/game-browser/components/camera-feeds.md "camera-feeds") | Once the building is confirmed, each camera sees the part of the wall on its screen. |
