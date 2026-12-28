# Link preview artwork

These five pictures show the same siege from different angles. We staged a battle with 256 defenders and 1,400 zombies using the game's own sprites, weapons and buildings. We used the built-in ImageGen tool to illustrate the battle and add [Leviathan](../../src/leviathan-art.ts) from the Field Guide. This boss appears in the guide's preview only.

| Link | What should be clear at a glance | Source | Preview |
| --- | --- | --- | --- |
| Home | Leviathan grips the rear wall while the horde closes in from every direction. | [WebP](art/home.webp) | [JPEG](home.jpg) |
| Room invite | One teammate repairs the wall while the other covers them. | [WebP](art/invite.webp) | [JPEG](invite.jpg) |
| Wave challenge | A survivor and Leviathan face off across a besieged fort. | [WebP](art/challenge.webp) | [JPEG](challenge.jpg) |
| Architecture article | Leviathan reaches for a gold crate above three screens sharing one battle. | [WebP](art/architecture.webp) | [JPEG](architecture.jpg) |
| Interactive map | Leviathan breaks through the road leading to the stronghold. | [WebP](art/map.webp) | [JPEG](map.jpg) |

## Rebuild and check

1. Keep the action readable in both the full frame and its central square. Leave the art free of text and wave numbers. The [link metadata](../../src/share.ts) supplies the invitation or the player's actual challenge target.
2. Save any new master in [art](art) with `cwebp -q 95 -m 6 -sharp_yuv`. Run `npm run cards` to export the 1200 × 630 JPEGs locally. The script keeps full color detail on pixel edges and rejects any card at or above 600,000 bytes. Only the JPEGs go into the site build.
3. Bump the image version in [src/share.ts](../../src/share.ts) when replacing published artwork. Run `npm run article` to refresh the article's embedded tags. Run `npm run build -- --hosted` and `npm run test:share` to check the resulting links with JavaScript disabled.

## Art direction for future prompts

Follow the [marketing rule](../../AGENTS.md#marketing). Use wide, edge-to-edge arcade pixel art with crisp stepped outlines. Contrast blue steel and deep violet shadows with warm muzzle flashes and orange fire. Put a few expressive characters in front of hundreds of much smaller players. Fill the space beyond the walls with hundreds or thousands of zombies.

For the homepage, look down on a highway crossing. Center the red headband survivor firing a minigun between two teammates and a gold crate. Build several rings of wooden barricades and steel walls. Fire turrets from the towers. Protect the gates with spike walls, striped blast walls and open snares. Check the [building art](../../src/defenses.ts) and [active zombie types](../../src/infected.ts) as the game changes.

Make each enemy easy to find. Check the [Field Guide size comparison](../../src/leviathan.ts) as well as the regular enemies. Leviathan is twice as wide as a Colossus. Show its six eyes, huge claws and glowing throat. Put spiked Colossi in the upper corners and reaching Walkers in the foreground. Give the Brutes with yellow shoulder pads room on the road. Mix orange-haired Runners, blue-helmeted Armored zombies, purple Lashers, lime Bloaters and horned Ravagers into both flanks.

Use the same cast for the other four angles. Move close to two teammates on the moonlit wall for the invite. Frame the sunset challenge between two rivals in profile. Spread one continuous panorama across the article's three screens, with a supply crate flying out of the center screen. For the map, set the fort on a floating town block and mark it with a red pin.
