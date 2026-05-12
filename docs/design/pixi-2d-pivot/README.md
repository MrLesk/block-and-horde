# PixiJS 2D Pivot Visual Reference

This folder is the visual reference pack for the PixiJS 2D renderer pivot. It
exists so implementation agents do not invent random screen designs or accept
unreviewed image-generation output.

## Scope

The mockups cover the current visible product surfaces:

- public home
- host lobby
- invite lobby
- local ready room for 1-16 offline players
- active arena HUD for dense online rooms
- mobile touch controls with dense-room overhead labels

The mockups are visual targets, not exact implementation specs. Runtime copy,
layout, and controls must still follow the canonical product docs and the
actual Vue/Nuxt routes.

## Current Screenshots

Current UI screenshots are saved in `current/`.

- `current/current-ui-contact-sheet.png`
- `current/current-home-desktop.png`
- `current/current-host-lobby-desktop.png`
- `current/current-invite-lobby-desktop.png`
- `current/current-game-ready-with-players-desktop.png`
- `current/current-game-fighting-desktop.png`
- `current/current-home-mobile.png`
- `current/current-host-lobby-mobile.png`
- `current/current-game-ready-mobile.png`

Current UI observations:

- The dark, blocky, high-contrast direction is usable and should not be thrown
  away.
- Several screens feel too empty for a game about rooms and horde pressure.
- Lobby and ready-room screens need stronger game-scene context, not only cards.
- The arena must support hundreds of online players and up to 16 local players,
  so persistent in-game UI chrome must stay minimal.
- Player-specific information belongs above the player sprite: name, health,
  ammo/status, and local-player marker where relevant.
- Mobile needs dedicated touch-control composition rather than a squeezed
  desktop layout.

## Imagegen Output

The accepted imagegen output is:

- `imagegen/imagegen-ui-direction-board.png`

Prompt source:

> Create a polished high-fidelity UI mockup board for Block & Horde's return to
> a 2D PixiJS sprite-rendered game. The game can show hundreds of online players
> and up to 16 offline local players, so the UI must be extremely minimal. Put
> player information above each player sprite: short player name, health bar,
> ammo/status icon, local player number when relevant. Show public home, host
> lobby, invite lobby, local ready room for 16 offline players, active arena HUD
> with dozens of visible players and hordes, and mobile touch controls with dual
> sticks and overhead labels.

Imagegen review:

- Keep: minimal global HUD, overhead player labels, clear local-player markers,
  room/lobby scale cues, mobile dual-stick composition, readable player and
  zombie silhouettes, and the restrained 2D tactical palette.
- Do not copy literally: generated fine text, exact room codes, exact icon
  details, or any malformed labels.
- Treat text as layout intent only. Implementation must use project-owned copy
  from the relevant route/component.
- Treat sprites as concept direction. TASK-85.2 still needs proper imagegen
  source assets and runtime sprite sheets.

## Cropped Mockups

Cropped per-screen mockups live in `mockups/`.

- `mockups/mockup-home.png`
- `mockups/mockup-host-lobby.png`
- `mockups/mockup-invite-lobby.png`
- `mockups/mockup-ready-room.png`
- `mockups/mockup-arena-hud.png`
- `mockups/mockup-touch-controls.png`

## Design Rules

- Prioritize readable 2D top-down gameplay over decorative 3D presentation.
- Keep active-play global UI minimal. It may show room, wave, timer, focused
  local-player weapon state, and small status indicators.
- Put player-specific information above player sprites instead of in persistent
  side panels: player name, health, ammo/status, and local-player marker where
  relevant.
- Design overhead labels for dense rooms: nearby/focused players get the richest
  detail, distant or crowded players get reduced but still actionable state.
- Keep panels compact and information-dense, but leave enough breathing room for
  repeated play.
- Use game-scene previews where they explain the player action: hosting,
  joining, getting ready, surviving, or using touch controls.
- Use player language: host, invite, join, ready, start, survive, wave, weapon,
  health, ammo.
- Do not expose renderer, WebRTC, authority, signaling, protocol, or transport
  language to players.
- Do not use purple gradients, generic sci-fi glow, arbitrary blobs, or random
  decorative symbols.
- Do not use large persistent rosters, dashboard panels, or player-stat sidebars
  during active play.
- Do not accept imagegen output until it has been visually reviewed at the
  target screen size.

## Task Mapping

- TASK-85.2 should use the imagegen board and cropped mockups as the art
  direction reference for real source sprites and runtime sprite sheets.
- TASK-85.3 should use `mockup-ready-room.png` and `mockup-arena-hud.png` as
  the primary visual targets for the PixiJS renderer replacement, especially
  overhead player info and minimal global HUD chrome.
- TASK-85.4 should preserve the arena/HUD readability of `mockup-arena-hud.png`
  while adding dense-horde and dense-player scale behavior.
- TASK-86 should use `mockup-touch-controls.png` as the mobile touch-control
  target, including the coexistence of nipplejs controls and overhead player
  information.
