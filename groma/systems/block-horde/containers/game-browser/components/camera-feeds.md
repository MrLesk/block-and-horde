---
type: C4 Component
title: Camera feeds
status: stable
groma:
  id: camera-feeds
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/interest.ts
    - scanner: typescript
      file: src/regions/appearance.ts
    - scanner: typescript
      file: src/camera.ts
    - scanner: typescript
      file: src/regions/visual.ts
    - scanner: typescript
      file: src/regions/spectate.ts
    - scanner: typescript
      file: src/regions/minimap.ts
  technology: Page subscriptions
  color: blue
  icon: camera
description: Sends each player the pages around their character or the teammate they watch.
---

One browser serves your camera. It requests changes to map blocks, each seven tiles wide and six high. It asks for the screen plus a margin, even across a border. Other players need their visible pose. You also need your own supplies and the number of the latest input that counted.

For the minimap, each area shares the tiles occupied by players and walls. Distant zombies share one dot per four-by-four square. The browser serving your camera combines those updates and sends the changes along with the nearby view. When you expand the minimap, it sends teammate numbers, health and recent actions in place of anonymous dots. Your regular camera stays on your character.

A downed teammate can be outside your view. The camera gets their location and can point to the nearest teammate who needs help without downloading the fight around them.

When you go down, the camera follows a living teammate. Browsers serving spectators ask each other who is alive. They track changes of map block only for the people being watched. The browser serving your camera keeps your own block too, so it knows when you revive.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/interest.ts](../../../../../../src/regions/interest.ts) | [src/render.ts](../../../../../../src/render.ts) | Supplies the next view | Visible changes |
| [src/regions/interest.ts](../../../../../../src/regions/interest.ts) | [src/controls.ts](../../../../../../src/controls.ts) | Confirms recent moves | Last input number |
