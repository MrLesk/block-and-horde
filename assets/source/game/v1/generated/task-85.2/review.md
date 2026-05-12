# TASK-85.2 Visual Review

## Accepted Source Images

- `source-sprite-board.png`: accepted as the source board for runtime sprite
  exports after deterministic crop and chroma-key cleanup.
- `overhead-player-info-review.png`: accepted as supplemental evidence for
  active-play overhead labels, dense online crowds, P1-P16 local markers, and
  minimal global HUD chrome.

## Runtime Export Evidence

- `task-85.2-runtime-contact-sheet.png`: generated from committed runtime PNGs
  at combat-scale icon size. It verifies the accepted set covers P1-P16 player
  treatments, zombie/brute/runner enemies, weapons, pickups, crates, barrels,
  wall/floor details, projectiles, combat effects, ground shadow, and UI/world
  markers.
- `task-85.2-combat-scale-preview.png`: generated from committed runtime PNGs.
  It verifies that compact overhead player labels, local-player markers, health
  bars, ammo pips, and reduced remote-player state remain readable without a
  persistent active-play roster panel.

## Review Notes

- The sprite board did not preserve the requested exact grid, so
  `assets/source/game/v1/export-task-85-2-assets.mjs` uses explicit crop
  rectangles instead of grid slicing.
- Cells containing generated text-like marker details were not used as source
  for runtime text requirements. The runtime wave marker uses the generated
  ring asset, and player label text in preview evidence is produced by the
  deterministic contact-sheet script.
- The accepted active-play direction keeps global HUD chrome small: wave, timer,
  and focused weapon state only. Player-specific information stays above player
  sprites.
- The accepted lobby/home/mobile UI direction remains the reviewed mockup set in
  `docs/design/pixi-2d-pivot/mockups/`; generated image text is not canonical.
