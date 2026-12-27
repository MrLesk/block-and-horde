---
type: Groma Flow
title: Join a friend
groma:
  id: join-a-friend
---

Open a six-character invite, meet the other browsers and keep playing after the setup connection closes.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Player](../actors/player.md "player") | [Invite page](../systems/block-horde/containers/game-site/components/invite-page.md "invite-page") | A friend opens the invite. A chat preview can read the page without taking a seat. |
| [Invite page](../systems/block-horde/containers/game-site/components/invite-page.md "invite-page") | [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | The game opens with the room code already filled in. |
| [Lobby and match](../systems/block-horde/containers/game-browser/components/lobby-ui.md "lobby-ui") | [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | A guest marks themselves ready so the host can see who will play. Once the match starts, guests can choose Join to enter right away. |
| [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | [Site delivery](../systems/block-horde/containers/game-site/components/site-delivery.md "site-delivery") | The site checks the connection request and the six-character code. |
| [Site delivery](../systems/block-horde/containers/game-site/components/site-delivery.md "site-delivery") | [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | The code leads everyone to the same room service. |
| [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | The service introduces the two browsers so they can open a WebRTC link. |
| [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | [Returning players](../systems/block-horde/containers/room-service/components/seat-tickets.md "seat-tickets") | A saved seat lets the guest close the setup socket and stay in the fight. |
