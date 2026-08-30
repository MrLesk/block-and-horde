# Runtime Sprite Image Generation Prompts

These notes preserve provenance for assets already present in the repository.
They are not visual direction and must not be reused as prompts for new
production work. Follow `docs/visual-language.md` and
`docs/business-requirements.md`.

Generated with the built-in Codex image generation path. The original generated
files remain in `/Users/alex/.codex/generated_images/019e1e38-c504-7e63-b8db-6a04cffc0489/`;
accepted workspace copies are stored in this folder.

## Runtime Sprite Source Board

Output: `source-sprite-board.png`

```text
Use case: stylized-concept
Asset type: production source board for Block & Horde, a browser-first 2D top-down cooperative arena game sprite set
Primary request: Create a cohesive original 2D top-down arcade sprite source board for runtime export. The board must show isolated sprites in a clean 8 column by 6 row grid, each centered in its own implicit cell with generous padding.
Scene/backdrop: perfectly flat solid #ff00ff chroma-key background for background removal. The background must be one uniform color with no shadows, gradients, texture, reflections, floor plane, lighting variation, or grid lines. Do not use #ff00ff anywhere in the sprites.
Subject, row by row from left to right: row 1 has sixteen distinct player survivor sprites P1-P16 as compact top-down chunky fighters with different suit/accent color treatments and readable weapon side; row 2 has zombie, brute zombie, runner zombie, pistol, shotgun, held grenade, health pickup, ammo pickup; row 3 has shotgun pickup, grenade pickup, wooden crate, explosive barrel, wall block, concrete floor tile detail, entrance marker, spawn marker; row 4 has pistol round projectile, shotgun pellet projectile, thrown grenade projectile, muzzle flash, hit spark, explosion core, blast ring, soft oval ground shadow; row 5 has downed marker, interact marker, wave marker, local-player crown/star marker, remote-player dot marker, player nameplate backing, compact health bar, compact ammo pips; row 6 has debris chunks, wall corner cap, cracked floor detail, scorch mark, revive pulse ring, objective arrow marker, danger marker, small status chevron.
Style/medium: polished original 2D game sprite art, top-down orthographic, chunky block-like silhouettes, hard edges, crisp readable shapes, modern tactical arcade look, no copied or traced third-party game art.
Composition/framing: every sprite isolated and centered in its cell, consistent camera angle, right side of character/enemy sprites reads as their forward direction for renderer rotation, no overlap between cells.
Color palette: dark concrete neutrals, cooperative cyan/amber/green/blue/pink player accents, sick green and red hostile enemies, warm orange explosions, high contrast against dark arena.
Constraints: no text, no labels, no watermarks, no UI panels, no cast shadows except the dedicated ground-shadow sprite, no contact shadows, no glow spilling into the chroma-key background, no photorealism, no 3D render look, no perspective camera, no brand marks.
```

## Overhead Player-Info Review Board

Output: `overhead-player-info-review.png`

```text
Use case: stylized-concept
Asset type: supplemental visual review board for Block & Horde overhead player-info treatment and compact active-play UI
Primary request: Create a polished 2D top-down combat-scale mockup board that reviews how generated sprites and overhead player information read during active play. Show a dark concrete arena with many small top-down players and zombies, compact labels above nearby players, and minimal global HUD chrome.
Scene/backdrop: dark concrete arena floor with walls, crates, barrels, pickups, projectiles, and effects. No visible development notes.
Subject: 1-16 local same-computer player fighters mixed with many remote online fighters and enemies. Nearby/focused players have compact overhead treatments with tiny nameplate backing, health bar, ammo/status pips, and P1/P2-style local marker; distant/crowded players reduce to compact dots or health strips. Include a small cluster showing local P1-P16 marker variety and a remote-player marker. Show no large persistent player roster panel during active combat.
Style/medium: original 2D arcade game mockup, top-down PixiJS sprite direction, chunky silhouettes, hard edges, dark concrete arena, readable at combat scale, not a 3D render.
Composition/framing: widescreen board with three small combat-scale examples: desktop active arena, dense online crowd crop, and mobile crop with movement stick left plus shoot control and next/previous weapon buttons near the right side. Keep labels and HUD compact.
Color palette: dark slate concrete, cooperative cyan/amber/green/pink/blue player accents, sick green/red enemies, warm explosions, coral action accents.
Constraints: no readable long UI copy, no room code text, no ready/not-ready labels, no large side roster, no dashboard panels, no networking terms, no WebRTC/signaling/authority text, no watermark, no copied third-party game assets or branding.
```
