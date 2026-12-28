# Block & Horde

## Git workflow

Commit directly to `main`. Use a separate branch or open a pull request only
if Alex explicitly asks for one.

## Marketing

Show Block & Horde at its most absurd and fun in all marketing materials,
including link previews, screenshots, artwork, trailers and videos.
Show hundreds of players surviving a late wave together in a spectacular
fortress, surrounded by hundreds or thousands of zombies. Show every zombie
type, including Leviathan, the largest boss in the Field Guide. Put every
defense, offensive building and trap to work.
Let the battle show how late the wave is. Leave wave labels off the artwork
and make the siege easy to read even in a small preview.

## Silent game tests

Keep all game tests, previews and playthroughs silent on the host computer.
Mute each test browser or player before the game loads, including guest
windows. Leave system volume, other apps and the player's saved settings alone.

Use headless Playwright Chromium with its default `--mute-audio` flag when
possible. For other browsers, verify that test output is muted before playing.
Check sound with audio meters or assertions. If a check needs audible playback,
ask first and continue with the silent checks.

## Production deployments

After every production deployment, compare the version on the live main menu
with `GAME_VERSION` in `src/version.ts` from the deployed build.

If the versions match, report only the live game version in the same
`v<number>` format as the menus. Omit the deployment ID. If the versions
differ or you cannot verify the live game, report the expected version and
what you could confirm.
