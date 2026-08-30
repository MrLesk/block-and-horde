# Runtime Sprite Visual Review

These notes preserve provenance for assets already present in the repository.
They are not visual direction and must not be used to approve new production
work. Follow `docs/visual-language.md` and `docs/business-requirements.md`.

## Accepted Source Images

- `source-sprite-board.png`: accepted as the source board for runtime sprite
  exports after deterministic crop and chroma-key cleanup.
- `overhead-player-info-review.png`: accepted as supplemental evidence for
  active-play overhead labels, dense online crowds, P1-P16 local markers, and
  minimal global HUD chrome.

## Runtime Export Evidence

- The runtime contact sheet was generated from committed runtime PNGs at
  combat-scale icon size. It verifies the recorded set covers P1-P16 player
  treatments, zombie/brute/runner enemies, weapons, pickups, crates, barrels,
  wall/floor details, projectiles, combat effects, ground shadow, and UI/world
  markers.
- The combat-scale preview was generated from committed runtime PNGs. It
  verifies that compact overhead player labels, local-player markers, health
  bars, ammo pips, and reduced remote-player state remain readable without a
  persistent active-play roster panel.

## Review Notes

- The sprite board did not preserve the requested exact grid, so its exporter
  uses explicit crop rectangles instead of grid slicing.
- Cells containing generated text-like marker details were not used as source
  for runtime text requirements. The runtime wave marker uses the generated
  ring asset, and player label text in preview evidence is produced by the
  deterministic contact-sheet script.
- The accepted active-play direction keeps global HUD chrome small: wave, timer,
  and focused weapon state only. Player-specific information stays above player
  sprites.
