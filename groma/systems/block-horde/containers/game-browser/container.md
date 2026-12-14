---
type: C4 Container
title: Game browser
status: stable
groma:
  id: game-browser
  parent: block-horde
  technology: JavaScript, Canvas and WebRTC
  color: yellow
  icon: browser
description: Plays the game and can run part of the fight.
---

Everyone loads the same app. The page handles controls, drawing, sound and connections to other players. A Web Worker is a separate thread in that browser. It can run the fight in the east and keep a backup of the west while the page draws your view.

The room owner usually runs the whole arena through 20 players. A larger team can share the work. A player who only needs a camera view can play without a worker.

Only the browser in charge of a tile can give away its crate. A camera can show the crate from either side.
