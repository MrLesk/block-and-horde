# PixiJS 2D Pivot Visual Reference

This folder is the visual reference pack for the PixiJS 2D renderer pivot. It
exists so implementation agents do not invent random screen designs or accept
unreviewed image-generation output.

## Scope

The mockups cover the current visible product surfaces:

- public home
- room lobby for hosts and guests
- active arena HUD for dense online rooms
- mobile touch controls with dense-room overhead labels

Mobile touch-control composition is included only as TASK-86 reference material.
It is not part of the PixiJS renderer migration scope.

The mockups are visual references only. They are not the source of truth.
Runtime copy, layout, controls, and behavior must follow the written task
acceptance criteria, task Definition of Done, this README, the canonical product
docs, and the actual Vue/Nuxt route contracts. Generated image text, room codes,
labels, icons, and fine details must be ignored when they conflict with written
requirements.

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
- Hosting and joining should use the same lobby surface; only the host start
  action differs.
- The lobby must visibly support P1-P16 host-computer slots and more than 100
  invited players in one room roster.
- Host-computer players are separate fighters controlled from the same
  computer/browser. They should read as P1-P16 seats.
- The lobby has no ready/not-ready state.
- Occupied P1-P16 seats can be removed from the lobby.
- The arena must support hundreds of invited players and up to 16
  host-computer players, so persistent in-game UI chrome must stay minimal.
- Player-specific information belongs above the player sprite: name, health,
  ammo/status, and local-player marker where relevant.
- Mobile needs dedicated touch-control composition rather than a squeezed
  desktop layout, and weapon selection cannot rely on a wide weapon strip.

## Imagegen Output

The current reviewed imagegen output is:

- `imagegen/imagegen-ui-direction-board.png`
- `imagegen/imagegen-local-player-semantics-board.png`

Runtime sprite source art and visual review evidence for TASK-85.2 live under:

- `../../../assets/source/game/v1/generated/task-85.2/source-sprite-board.png`
- `../../../assets/source/game/v1/generated/task-85.2/overhead-player-info-review.png`
- `../../../assets/source/game/v1/generated/task-85.2/task-85.2-runtime-contact-sheet.png`
- `../../../assets/source/game/v1/generated/task-85.2/task-85.2-combat-scale-preview.png`

Directional actor source art and visual review evidence for TASK-88 live under:

- `../../../assets/source/game/v1/generated/task-88/source-player-p01-p04.png`
- `../../../assets/source/game/v1/generated/task-88/source-player-p05-p08.png`
- `../../../assets/source/game/v1/generated/task-88/source-player-p09-p12.png`
- `../../../assets/source/game/v1/generated/task-88/source-player-p13-p16.png`
- `../../../assets/source/game/v1/generated/task-88/source-enemies.png`
- `../../../assets/source/game/v1/generated/task-88/task-88-directional-actor-contact-sheet.png`
- `../../../assets/source/game/v1/generated/task-88/task-88-combat-scale-directional-preview.png`
- `../../../assets/source/game/v1/generated/task-88/prompts.md`
- `../../../assets/source/game/v1/generated/task-88/review.md`

Prompt source:

> Create a polished high-fidelity UI mockup board for Block & Horde's return to
> a 2D PixiJS sprite-rendered game. Use the distressed beige/red Block & Horde
> logo direction, dark textured background, coral primary button, quiet framed
> info cards, and chunky typography. Show home, room lobby, active desktop
> arena, and mobile arena. The lobby must use the same layout for hosts and
> guests, show P1-P16 host-computer slots, and continue 100+ invited players in
> the same scrollable roster. Active play uses a minimal global HUD with player
> information above sprites. Mobile uses a movement stick, a shoot crosshair,
> next/previous weapon buttons, and the current weapon near the shoot control.

Imagegen review:

- Keep: the large distressed beige/red logo direction, home composition with
  quick play plus host/join actions, room lobby structure, P1-P16
  host-computer grid, invite-player continuation in the same roster, minimal
  active-play global HUD, overhead player labels, mobile next/previous weapon
  buttons, and readable player/zombie silhouettes.
- Do not copy literally: generated fine text, exact room codes, exact icon
  details, or any malformed labels.
- Do not copy generated ready/not-ready labels. The canonical lobby has no ready
  state.
- Treat text as layout intent only. Implementation must use project-owned copy
  from the relevant route/component.
- Treat sprites as concept direction. TASK-85.2 still needs proper imagegen
  source assets and runtime sprite sheets.

## Cropped Mockups

Cropped per-screen mockups live in `mockups/`.

- `mockups/mockup-home.png`
- `mockups/mockup-arena-hud.png`
- `mockups/mockup-mobile-arena.png`

## Mockup Mapping

- `mockups/mockup-home.png`: TASK-87 home implementation reference.
- `mockups/mockup-arena-hud.png`: TASK-85.3 renderer implementation reference
  and TASK-85.4 dense-scene scale reference.
- `mockups/mockup-mobile-arena.png`: TASK-86 touchscreen control reference.
- `imagegen/imagegen-ui-direction-board.png`: TASK-85.2 visual-direction review
  reference, not an implementation source of truth.

## Design Rules

- Use the distressed beige/red Block & Horde logo direction from the mockups.
- Home keeps quick play as the primary action and still exposes host and join
  paths.
- Hosts and guests use the same lobby layout. The host can start the game; other
  players use the same surface without that host-only action.
- The lobby must fit P1-P16 host-computer slots and more than 100 invited
  players in one room roster. The desktop page stays fixed to the viewport; the
  roster scrolls internally when it exceeds the visible area. Guests see
  occupied host-computer fighters as plain fighter cards, not as host input
  setup cards.
- Host-computer players are P1-P16 seats controlled from this computer/browser.
  They are distinct fighters in the room.
- Occupied P1-P16 slots keep remove controls.
- Do not add ready/not-ready state, ready buttons, or waiting-for-ready copy to
  the lobby.
- Prioritize readable 2D top-down gameplay over decorative 3D presentation.
- Player and enemy actors use committed eight-direction sprite frames instead
  of visual rotation of one flat actor sprite.
- Keep active-play global UI minimal. It may show room, wave, timer, focused
  local-player weapon state, and small status indicators.
- Put player-specific information above player sprites instead of in persistent
  side panels: player name, health, ammo/status, and local-player marker where
  relevant.
- Design overhead labels for dense rooms: nearby/focused players get the richest
  detail, distant or crowded players get reduced but still actionable state.
- In dense arena scenes, same-computer P1-P16 markers remain visually distinct
  from invited-player names. The renderer keeps focused and host-computer labels
  first, then uses nearby invited-player names within the remaining label budget.
- Keep panels compact and information-dense, but leave enough breathing room for
  repeated play.
- Use game-scene previews where they explain the player action: hosting,
  joining, assembling fighters, surviving, or using touch controls.
- Use player language: host, invite, join, start, survive, wave, weapon, health,
  ammo.
- Do not expose renderer, WebRTC, authority, signaling, protocol, or transport
  language to players.
- Do not use purple gradients, generic sci-fi glow, arbitrary blobs, or random
  decorative symbols.
- Do not use large persistent rosters, dashboard panels, or player-stat sidebars
  during active play.
- Do not use a wide mobile weapon strip. Mobile weapon selection uses compact
  next/previous buttons near the shoot control and shows only the current weapon.
- Do not accept imagegen output until it has been visually reviewed at the
  target screen size.

## Task Mapping

- TASK-87 should use `mockup-home.png` as the implementation target for the
  public home. The shared host/guest lobby follows the current written roster
  rules in this README and the canonical product docs.
- TASK-85.2 should use the imagegen board and cropped mockups as the art
  direction reference for real source sprites and runtime sprite sheets.
- TASK-85.3 should use `mockup-arena-hud.png` as the primary visual target for
  the PixiJS renderer replacement, especially overhead player info and minimal
  global HUD chrome.
- TASK-85.4 should preserve the arena/HUD readability of `mockup-arena-hud.png`
  while adding dense-horde and dense-player scale behavior.
- TASK-86 should use `mockup-mobile-arena.png` as the mobile touch-control
  target, including nipplejs controls, next/previous weapon buttons, the current
  weapon near the shoot control, and overhead player information.
