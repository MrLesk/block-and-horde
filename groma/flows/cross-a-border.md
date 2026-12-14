---
type: Groma Flow
title: Cross a border
groma:
  id: cross-a-border
---

Player 10 runs west with 77 health. A numbered transfer moves the character once and redirects the next input.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Player](../actors/player.md "player") | [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | After collecting the crate, player 10 keeps moving west. Their connection stays open. |
| [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The browser serving the view sends the move to the east, which still owns the character. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | The east sees that the next position belongs to the west. |
| [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | The east assigns a transfer number. It tells the view about the crossing so new controls can wait. |
| [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | [Saved steps](../systems/block-horde/containers/game-browser/components/backup-log.md "backup-log") | The east saves the departure, including health, supplies and the action in flight. |
| [Border crossings](../systems/block-horde/containers/game-browser/components/border-events.md "border-events") | [Game connections](../systems/block-horde/containers/game-browser/components/area-links.md "area-links") | The transfer travels west. Its number lets the west recognize a repeat. |
| [Game connections](../systems/block-horde/containers/game-browser/components/area-links.md "area-links") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The west records the arrival and confirms it. Future moves go west. Only the affected browsers need this update. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Camera feeds](../systems/block-horde/containers/game-browser/components/camera-feeds.md "camera-feeds") | One player 10 appears in the west with all 77 health. Nearby cameras follow the move. |
