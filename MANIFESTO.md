# The Block & Horde Manifesto

Block & Horde is a browser-first cooperative survival game about fighting an
escalating horde while reshaping the arena with improvised defenses. Players do
not protect a scripted objective or solve prescribed lanes. They protect one
another, turn weapons and placed objects into temporary plans, and discover how
long those plans survive contact with the next wave.

The central idea is simple: **fighting and building are one continuous play
loop**. A barricade is not something chosen in a separate planning screen. It is
a move made under pressure, with immediate physical consequences for players,
enemies, projectiles, and every decision that follows.

## The Player Promise

Block & Horde should let friends begin quickly, understand the immediate danger,
and create their own answer to it.

- Start locally or invite friends without an account or matchmaking ceremony.
- Move, shoot, collect supplies, and place defenses with one compact action
  language.
- Build wherever the physical arena allows instead of following tower pads,
  lanes, or prescribed layouts.
- Turn walls, hazards, weapons, enemy behavior, and arena geometry into tactics
  that were not authored in advance.
- Survive escalating waves until the group is overrun, then restart quickly and
  try a different plan.

The game supplies pressure and interacting tools. The players supply the plan.

## The Core Loop

```text
join -> enter the arena -> fight -> build -> adapt -> recover -> face more pressure -> fall -> restart
```

- **Join:** play from one browser or enter a friend's room from an invite.
- **Enter the arena:** begin with enough combat and building capability to make
  a meaningful decision immediately.
- **Fight:** move, aim, fire, rescue teammates, and keep the horde from taking
  control of the room.
- **Build:** place temporary defenses and hazards during live play, not in a
  separate construction phase.
- **Adapt:** respond when enemies break, bypass, exploit, or turn those defenses
  against the group.
- **Recover:** use the space between pressure peaks to collect supplies,
  rebuild, and reposition.
- **Fall and restart:** record how far the group reached and return to play
  without turning failure into administrative work.

There is no final victory state. The run is the story: the layout the players
created, the improvisations that worked, and the collapse that finally ended
them.

## Design Principles

1. **The players are the objective.** Survival, rescue, and cooperation matter
   because the group itself is what must endure. There is no mandatory base,
   crystal, or scripted structure that replaces the players as the center of
   the match.
2. **Fight and build in the same moment.** Construction uses the same immediate,
   readable interaction model as weapons. The game does not stop and become a
   management interface when somebody wants to place a defense.
3. **Freedom replaces prescribed solutions.** No visible build grid, fixed lane,
   tower pad, required layout, or protected strategy tells players how the room
   must be defended. Placement follows understandable physical constraints.
4. **Freedom has consequences.** Defenses occupy space, take damage, obstruct
   movement, interact with attacks, and may create new danger. A strong layout
   buys time; it does not permanently solve the match.
5. **Defenses change the problem.** Walls redirect pressure. Hazards reward
   timing. Volatile objects can save the group or destroy its safe space.
   Enemies should force players to reconsider a defense instead of merely
   waiting outside it.
6. **Few legible systems beat many shallow ones.** New weapons, enemies, props,
   and upgrades earn their place through useful interactions with the existing
   game. Content count is not a substitute for tactical depth.
7. **Pressure should be readable.** Players must be able to identify threats,
   safe space, buildable space, projectiles, pickups, and teammate state while
   the arena is crowded.
8. **Cooperation creates roles without assigning them.** Players may naturally
   build, control crowds, manage hazards, rescue teammates, or hold an opening.
   The game should enable those roles without classes or role locks dictating
   them.
9. **Local and online play are the same game.** Input source and network
   distance may differ, but combat rules, authority, simulation, and room
   behavior do not fork into separate products.
10. **The host owns the match.** The hosting browser is the gameplay authority.
    Guests contribute inputs and render host-authored state. Cloud services do
    not become a hidden gameplay server.
11. **Cloud services stay quiet.** Hosting and room setup use only the service
    needed to load the game and connect browsers. Gameplay traffic belongs to
    the players' WebRTC connections, not the signaling layer.
12. **Player language comes first.** Players host, join, invite, fight, build,
    reconnect, or encounter a connection problem. Networking and simulation
    terminology stays in technical documentation unless a player action depends
    on it.
13. **Originality is a production rule.** The game's name, world, art, audio,
    maps, characters, interface, progression, and exact system combinations are
    created for Block & Horde. External research must be translated into the
    game's own product language before it enters the repository.

## Product Boundaries

Block & Horde is not:

- a conventional lane-defense game with fixed paths and tower slots;
- a base-defense game where protecting an object matters more than protecting
  the players;
- a pure arena shooter whose space never changes;
- a cloud-simulated multiplayer service;
- an account-driven progression economy required to enjoy a complete run;
- a technical networking interface presented as a game lobby;
- a content treadmill where quantity hides weak interactions.

These boundaries do not prohibit progression, new tools, varied arenas, or
additional modes. They keep the fight-build-survive loop as the center of
gravity.

## Risks, Named Honestly

1. **One perfect bunker.** Free placement can collapse into a dominant sealed
   layout. Mitigation: destructible defenses, varied approaches, enemy pressure
   that attacks static safety, and arena geometry that rewards adaptation.
2. **Freedom becoming confusion.** Unrestricted placement can produce tiny
   leaks, unclear collisions, or accidental traps. Mitigation: honest placement
   previews, readable footprints, clear rejection feedback, and recovery actions
   that preserve player agency.
3. **Chaos becoming noise.** More fighters, enemies, structures, and effects can
   erase the information needed to play. Mitigation: shape-first art, strict
   presentation budgets, short effects, and local in-world status.
4. **The host becoming the ceiling.** Every guest and gameplay object adds work
   to one browser and its uplink. Mitigation: evidence-based room limits,
   bounded simulation and presentation budgets, compact state, and real-browser
   network validation.
5. **Direct connections excluding players.** Some networks cannot establish the
   required browser-to-browser path. Mitigation: free STUN discovery, an honest
   and helpful unsupported-network outcome, and no hidden relay path.
6. **Infrastructure leaking into the product.** Accurate internal terminology
   can still be poor player communication. Mitigation: describe the outcome and
   the next useful action before exposing any implementation detail.
7. **Identity dilution.** Familiar genre ingredients can produce a generic or
   derivative game. Mitigation: project-owned assets, deliberate naming, original
   arenas and characters, and system choices judged by this manifesto rather
   than by resemblance to another work.

## The Questions That Guide Product Changes

- Does this deepen the continuous fight-and-build loop?
- Does it give players another meaningful plan instead of another prescribed
  answer?
- Are the consequences understandable during live combat?
- Does it improve cooperation without assigning mandatory roles?
- Can the host simulate and publish it within an explicit budget?
- Does it behave consistently in local, LAN, and online rooms?
- Can the player understand the outcome without knowing the networking or
  simulation architecture?
- Is the added complexity justified by what players can now do?
- Does it make Block & Horde more distinct and internally coherent?

If a proposed change conflicts with this manifesto, surface the conflict as a
product decision. Do not silently move the game's center of gravity as an
implementation detail.
