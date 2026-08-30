# Generated Sprite Prompts

These notes preserve provenance for assets already present in the repository.
They are not visual direction and must not be reused as prompts for new
production work. Follow `docs/visual-language.md` and
`docs/business-requirements.md`.

## Source Board

Generated with the Codex built-in image generation path.

```text
Use case: stylized-concept
Asset type: production source board for a 2D top-down browser arena game sprite set
Primary request: Create a cohesive original top-down sprite board for Block & Horde, a cooperative arena game with chunky zombie-survival action, without copying or referencing any existing game assets or protected identity.
Scene/backdrop: perfectly flat solid #ff00ff chroma-key background for background removal. The background must be one uniform color with no shadows, gradients, texture, reflections, floor plane, or lighting variation. Do not use #ff00ff anywhere in the sprites.
Subject: multiple isolated top-down game sprites arranged in a clean grid with generous padding: two player characters in tactical blocky outfits, a basic zombie, a heavier brute zombie, wooden crate, explosive barrel, debris chunks, health pickup, ammo pickup, shotgun pickup, grenade pickup, pistol round, shotgun pellet, grenade projectile, explosion core, hit spark, downed marker, interact marker, wave marker.
Style: polished stylized 2D game art, orthographic top-down, chunky silhouettes, crisp edges, readable at small size, subtle internal detail, strong color language, modern tactical arcade look, original designs only.
Technical constraints: sprites must be isolated, centered in their own implicit cells, no text, no labels, no watermark, no cast shadows, no contact shadows, no glow spilling into the background, no perspective camera, no photorealism. Right side of each character/enemy sprite should read as forward direction for renderer rotation.
```

## Runtime Export Notes

The source board was cropped into 64 by 64 transparent PNG runtime sprites. The
magenta chroma-key background was removed during export. The runtime aliases stay
unchanged so rendering code continues to map simulation state through the
manifest rather than hard-coded paths.
