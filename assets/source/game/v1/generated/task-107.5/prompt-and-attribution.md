# TASK-107.5 Source Prompts And Attribution

The three source sheets in this directory were created for Block & Horde with
Codex built-in image generation. The runtime exports are project-owned generated
artwork for this repository. No third-party game assets, branding, characters,
interfaces, maps, audio, or copied sprites were used.

The source sheets use a flat `#ff00ff` chroma-key background and the deterministic
exporter at `assets/source/game/v1/export-task-107-5-assets.mjs` for cropping,
background removal, resizing, manifest registration, and review sheets.

## Spitter Source

An original chunky industrial ranged horde enemy with bone-gray skin, soot-dark
work gear, and chartreuse throat and shoulder sacs. The sheet contains eight
top-down oblique directions in this order: east, southeast, south, southwest,
west, northwest, north, northeast. The prompt required consistent proportions,
palette, lighting, and 64-pixel readability with no text, marks, shadows, or
detached fragments.

## Tool Source

An original ten-item industrial sprite sheet in canonical order: Sidearm,
Scattergun, Grenade, Repeater, Barricade kit, Volatile Drum, Trip Charge, Bolt
Driver, Remote Charge, and Breach Launcher. The prompt required distinct
silhouettes, consistent top-down oblique perspective, hazard accents, and
64-pixel readability with no characters, hands, text, branding, or loose props.

## Projectile Source

An original four-item projectile sheet containing the Repeater round, Bolt,
Breach round, and Spit projectile, all facing east. The prompt required compact
hard-edged silhouettes readable between 32 and 48 pixels with no text, smoke,
shadows, or extra objects.
