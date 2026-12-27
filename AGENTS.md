# Block & Horde

## Git workflow

Commit directly to `main`. Use a separate branch or open a pull request only
if Alex explicitly asks for one.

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

Report the live game version in your final reply using the same `v<number>`
format as the menus. Include the deployment ID when available. If the versions
differ or you cannot verify the live game, report the expected version and
what you could confirm.
