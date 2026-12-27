---
type: Groma Flow
title: Build across areas
groma:
  id: build-across-areas
---

Stand in one area and place a block in the next. The area that owns the target square handles the build, using your own supply of that defense.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Player](../actors/player.md "player") | [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | Select a barricade and point at a square across the line. |
| [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The area running your character receives the target square. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | The game finds the area that owns that square. |
| [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | [Building](../systems/block-horde/containers/game-browser/components/construction.md "construction") | Your area sets aside one defense. For a repair it matches the wall on the square. |
| [Building](../systems/block-horde/containers/game-browser/components/construction.md "construction") | [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | Send the request and the type of defense to the target area. That area checks your reach and decides who gets the square. |
| [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | [Game connections](../systems/block-horde/containers/game-browser/components/area-links.md "area-links") | Return the unused defense to your supply. Number each transfer so a repeated message cannot return it twice. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Camera feeds](../systems/block-horde/containers/game-browser/components/camera-feeds.md "camera-feeds") | Confirm the block and show it to nearby players. The neighboring area also needs its position to block movement. |
