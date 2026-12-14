---
type: Groma Flow
title: Split the arena
groma:
  id: split-the-arena
---

The 21st player joins. See how a single area can turn into three when enough browsers qualify.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Host](../actors/host.md "host") | [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | The host starts co-op. The room owner usually runs the whole arena through 20 players. |
| [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | The page starts a Web Worker to run the first area. The page keeps reading controls and drawing the game. |
| [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | A 21st player joins the current wave. The room checks whether it can share the work. |
| [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | [Browser checks](../systems/block-horde/containers/game-browser/components/peer-selection.md "peer-selection") | Candidates need two good readings, a visible tab and a direct link. A slower phone can keep playing. |
| [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | [Arena layout](../systems/block-horde/containers/game-browser/components/arena-layout.md "arena-layout") | With enough candidates, 21 players give a target of three areas. A crowded camp gets smaller rectangles. |
| [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | [Game connections](../systems/block-horde/containers/game-browser/components/area-links.md "area-links") | The new owners open links to their neighbors, players and backups. |
| [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | Three browsers each run one area in a Web Worker. The room owner manages the room and plays through an ordinary camera. |
