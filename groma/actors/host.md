---
type: C4 Actor
title: Host
status: stable
groma:
  id: host
  color: yellow
  icon: team
description: Starts the room and invites the team.
---

The host chooses when to start and can pause the match. The browser begins as the room owner. A different player can take over if the host leaves.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Host](host.md "host") | [Site delivery](../systems/block-horde/containers/game-site/components/site-delivery.md "site-delivery") | Opens the website | HTTPS |
| [Host](host.md "host") | [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | Starts a match | Host controls |
