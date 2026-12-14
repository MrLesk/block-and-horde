---
type: C4 Component
title: Music and effects
status: stable
groma:
  id: sound
  parent: game-browser
  code:
    - scanner: typescript
      file: src/audio.ts
    - scanner: typescript
      file: src/music.ts
  technology: Web Audio
  color: yellow
  icon: audio
description: Responds to the changing pressure of the fight.
---

The browser creates sound locally. Music follows the wave and action. Effects respond to game events. A separate music switch lets a player keep sound effects on while the score is quiet.
