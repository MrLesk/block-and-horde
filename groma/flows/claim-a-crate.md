---
type: Groma Flow
title: Claim a crate
groma:
  id: claim-a-crate
---

Two players have 52 health. Only one can take the crate. Follow player 10 as the winning claim becomes safe to show.

## Steps

| From | To | Action |
| --- | --- | --- |
| [Player](../actors/player.md "player") | [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | At step 12 you and a friend run for the same crate. You’re P10. Your friend is P9. Both of you have 52 health. |
| [Controls and prediction](../systems/block-horde/containers/game-browser/components/player-input.md "player-input") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | The east owns the crate’s tile. Your claim stays in the east. Your friend’s claim crosses from the west. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Fight and loot](../systems/block-horde/containers/game-browser/components/game-rules.md "game-rules") | By step 14 the east has chosen P10. Its backups still have the older record. Losing the east could change the winner. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Scene changes](../systems/block-horde/containers/game-browser/components/scene-changes.md "scene-changes") | The east puts both changes in record 8. The crate disappears and your health goes from 52 to 77. |
| [Scene changes](../systems/block-horde/containers/game-browser/components/scene-changes.md "scene-changes") | [Saved steps](../systems/block-horde/containers/game-browser/components/backup-log.md "backup-log") | At step 15 the backups have record 8. They send back the number they saved. You still see 52 health. |
| [Saved steps](../systems/block-horde/containers/game-browser/components/backup-log.md "backup-log") | [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | At step 16 the replies reach the east. Two of the three backups are enough to confirm the award. |
| [Area clock](../systems/block-horde/containers/game-browser/components/area-clock.md "area-clock") | [Camera feeds](../systems/block-horde/containers/game-browser/components/camera-feeds.md "camera-feeds") | The east sends the confirmed change to nearby cameras, including the one across the border. |
| [Camera feeds](../systems/block-horde/containers/game-browser/components/camera-feeds.md "camera-feeds") | [Arena view](../systems/block-horde/containers/game-browser/components/arena-view.md "arena-view") | At step 17 you see 77 health. Your friend still has 52 and gets a smaller share of the ammo. |
