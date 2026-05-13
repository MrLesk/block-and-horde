# TASK-88 Visual Review

## Accepted Source Images

- `source-player-p01-p04.png`: accepted for directional source art for P1-P4.
- `source-player-p05-p08.png`: accepted for directional source art for P5-P8.
- `source-player-p09-p12.png`: accepted for directional source art for P9-P12.
- `source-player-p13-p16.png`: accepted for directional source art for P13-P16.
- `source-enemies.png`: accepted for zombie, brute, and runner directional
  source art.

## Review Notes

- The accepted player boards preserve clear identity color families across all
  eight directions and keep held-weapon silhouettes readable at combat scale.
- The accepted enemy board keeps distinct silhouettes: the zombie is narrower
  with reaching arms, the brute is wider and heavier with a damaged arm, and the
  runner is smaller and sharper.
- Host and guest renderer-facing aliases intentionally share P1 and P2
  directional source frames. This keeps host and guest explicit in the asset
  contract without creating duplicate character identities.
- Generated source art is used only as production source for committed runtime
  actor assets. Review labels in generated evidence are annotations, not
  product UI copy or product rules.

## Runtime Export Evidence

- `task-88-directional-actor-contact-sheet.png`: deterministic contact sheet
  generated from committed runtime PNGs. It shows every actor identity across
  east, southeast, south, southwest, west, northwest, north, and northeast.
- `task-88-combat-scale-directional-preview.png`: deterministic combat-scale
  review support image showing mixed P1-P16 local players, explicit host/guest
  source identities, zombie, brute, runner, and dense enemy examples.

## Deterministic Export

`assets/source/game/v1/export-task-88-directional-actors.mjs` crops the accepted
imagegen source boards by row and direction, removes the chroma-key background,
exports transparent 64 by 64 actor frame PNGs, updates the runtime manifest
actor entries, and writes the review contact sheet plus combat-scale preview.
