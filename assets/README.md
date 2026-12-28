# Character art

[actors.webp](actors.webp) contains six selectable survivors and eight zombie types. The original models live in [scripts/sprites](../scripts/sprites/). The picker uses the same frames you see in the arena. Each model is built from layers of colored pixels. The exporter turns it, lights it, adds outlines and finishes details such as eyes and teeth at the game's pixel scale.

[actors.json](actors.json) records the rectangle and foot position of each pose. The same pose number selects a frame during export and during play. The build checks that the image and coordinates belong together. The hosted game loads the WebP separately. Standalone HTML includes both. The weapons in [held.ts](../src/held.ts) rotate independently so the aim stays precise.

The [development guide](../docs/developing.md#character-art-and-rendering-speed) explains how to rebuild and test the sheet.

# Title art

The built-in imagegen tool created [last-light.png](last-light.png) for this game.
The title, menus, characters, scenery and effects are drawn separately in code.

## Hosted images

The hosted build uses the files in [site/](site/). The full-size PNG remains the source for offline play and captures. Run `node scripts/site-art.mjs` to refresh both title backgrounds and the article sky. The narrow version crops the survivor and sunset for portrait screens. The [build script](../scripts/build.mjs) also exports the article screenshots as lossless WebP and the map terrain as AVIF. The offline article keeps all illustrations embedded.

The [link preview artwork](share/README.md) has its own source illustrations and generation prompts.

## Generation prompt

Ultra-wide 16:9 horizontal edge-to-edge title screen BACKGROUND ILLUSTRATION ONLY for an original arcade zombie game. No typography, letters, logos, buttons, interface, HUD, border or watermarks anywhere. Beautiful premium authentic PIXEL ART, confident crisp hard square pixels with deliberately limited clusters, strong silhouettes and clean outlines, dramatic readable composition, like a handcrafted 480 x 270 pixel arcade game cover upscaled with nearest neighbor. Full of personality. No 3D rendering, no painterly brush strokes. Epic sunset over an abandoned American rural highway leading towards a ruined city, ragged pines, leaning power poles and sagging wires, atmospheric layers of distant forested hills, smoke trails, far flocks of birds, thin horizontal coral pink and vermilion sunset clouds and a luminous huge pale yellow setting sun near x=68% just above horizon. Deep violet upper sky, electric orange and peach light at horizon. Teal-black and indigo foreground shadows with brilliant orange rim light. On the RIGHT THIRD at x=78%, a single iconic adult survivor, dynamic rear three-quarter view with a readable rugged profile watching the horde across a rough wooden plank barricade. Big graphic character from thigh up at bottom edge to head at y=29%, messy dark hair, bright crimson red headband with tails blowing to the right in the wind, teal-blue rolled-up jacket, rugged olive canvas survival backpack with straps and bedroll. Holding a chunky stylized science-fiction pixel blaster looking toward the road. Below him, many distinct cartoon undead shambling towards the viewer along the golden road, green skin, glowing yellow eyes, blocky heads with uneven jaws, several reaching over the wooden barricade, many tiny silhouettes in distance, a derelict car. Compose every key detail ON THE RIGHT 56% of the image. Keep the entire LEFT 44% much darker, quiet negative space of shadowy deep midnight purple silhouetted trees, near-black foliage and sky for a title and buttons to be added later. One unified panorama, natural blend with no visible split. Scattered glowing orange fire motes. Exciting dramatic, adventurous. No text.
