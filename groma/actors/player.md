---
type: C4 Actor
title: Player
status: stable
groma:
  id: player
  color: blue
  icon: person
description: Runs out for a crate, builds cover and fights with friends.
---

A friend can join from a phone or laptop during a wave. Every player has a local view. Some browsers also help the team by running an area or remembering a backup.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [Player](player.md "player") | [Invite page](../systems/block-horde/containers/game-site/components/invite-page.md "invite-page") | Opens a friend’s link | HTTPS |
| [Player](player.md "player") | [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | Moves and aims | Keyboard, pointer or touch |
