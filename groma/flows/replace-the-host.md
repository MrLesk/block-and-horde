---
type: Groma Flow
title: Replace the host
groma:
  id: replace-the-host
---

The room owner closes the tab. The room service chooses a successor while the fight stays in the browsers.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | [Site delivery](../systems/block-horde/containers/game-site/components/site-delivery.md "site-delivery") | When the owner disappears, the remaining browsers return to the site for an election. |
| [Site delivery](../systems/block-horde/containers/game-site/components/site-delivery.md "site-delivery") | [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | The same room code leads back to the same directory. |
| [Room directory](../systems/block-horde/containers/room-service/components/room-directory.md "room-directory") | [Owner election](../systems/block-horde/containers/room-service/components/room-election.md "room-election") | Browsers report which copies survived. The service gives current copies priority. |
| [Owner election](../systems/block-horde/containers/room-service/components/room-election.md "room-election") | [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | A new term number tells everyone whose instructions to accept. Old permission expires. |
| [Room connections](../systems/block-horde/containers/game-browser/components/room-links.md "room-links") | [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | The new room owner checks the roster and which areas still have owners. |
| [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | [Area recovery](../systems/block-horde/containers/game-browser/components/area-recovery.md "area-recovery") | The team compares the latest complete records, including actions still crossing borders. |
| [Area recovery](../systems/block-horde/containers/game-browser/components/area-recovery.md "area-recovery") | [Saved steps](../systems/block-horde/containers/game-browser/components/backup-log.md "backup-log") | If an area owner is also gone, two of three backups must reply. Without enough copies the match can end here. |
| [Area recovery](../systems/block-horde/containers/game-browser/components/area-recovery.md "area-recovery") | [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | The surviving records supply the new assignments. The service never needs a copy of the fight. |
| [Area assignments](../systems/block-horde/containers/game-browser/components/area-control.md "area-control") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The players resume on fresh clocks. A restart can pause the action for several seconds. |
