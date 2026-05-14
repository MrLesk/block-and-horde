# TASK-88 Visual Review

## Accepted Source Images

- `source-player-p01-p04.png`: accepted for directional source art for P1-P4.
- `source-player-p05-p08.png`: accepted for directional source art for P5-P8.
- `source-player-p09-p12.png`: accepted for directional source art for P9-P12.
- `source-player-p13-p16.png`: accepted for directional source art for P13-P16.
- `source-enemies.png`: accepted for zombie, brute, and runner directional
  source art.

## TASK-90 Replacement Review

TASK-90 replaced only the defective directional source boards:

- `source-player-p01-p04.png`: replaced because the previous P1-P4 directional
  language did not clearly oppose east and west and made front/back reads
  inconsistent at runtime scale.
- `source-player-p09-p12.png`: replaced because the previous P9-P12 directional
  language had the same east/west and front/back readability problem.
- `source-enemies.png`: replaced because the previous enemy north/south reads
  were inverted or ambiguous.

The replacement prompts kept the same eight-column order:

```text
east, southeast, south, southwest, west, northwest, north, northeast
```

Each generated source board was required to use a flat `#ff00ff` chroma-key
background with no labels, text, watermarks, shadows, grid lines, or UI marks.
The accepted boards preserve distinct actor identities, readable held
weapons or arms, clear east/west opposition, north as back/up, south as
front/down, and distinct diagonal poses.

The first regenerated enemy board was rejected because east and west did not
clearly oppose each other. The accepted second enemy board and the accepted
P1-P4 and P9-P12 boards were exported with the existing deterministic exporter.
No exporter algorithm change is required for TASK-90.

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
