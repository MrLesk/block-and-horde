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
