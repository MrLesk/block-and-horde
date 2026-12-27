---
type: C4 Component
title: Fight and loot
status: stable
groma:
  id: game-rules
  parent: game-browser
  code:
    - scanner: typescript
      file: src/regions/sector.ts
    - scanner: typescript
      file: src/game.ts
    - scanner: typescript
      file: src/infected.ts
    - scanner: typescript
      file: src/charge.ts
    - scanner: typescript
      file: src/grid.ts
    - scanner: typescript
      file: src/props.ts
  technology: Local game simulation
  color: orange
  icon: crate
description: Resolves movement, zombies, hits and pickups on the owning side.
---

Cars, trucks and red barrels explode once. Vehicle wrecks keep blocking the road. Broken barrels and wooden boxes leave open tiles. Each box has a one in four chance of leaving a gold crate if space allows.

The same rules drive one area and many. A neighbor’s copy helps with collisions, but only the owner changes a character or crate. With two claims, the first valid one the owner processes wins. A player with 52 health reaches 77 on pickup. They get the largest ammo refill and one wave’s refill of each unlocked wall and snare. The rest of the team gets a smaller ammo refill, including players in other areas. Each supply stops at its carry limit.

Shots fly over barricades. A blast carries the friendly fire setting from the moment it went off. Each area applies that rule to its own walls and players. A dying Bloater can hurt players within three tiles even with friendly fire off.

Each gold crate refills the collector’s armor. The first, third and sixth personal pickups raise the limit to 10, 20 and 30 points. Armor absorbs damage before health. The player carries the current points and crate count across area boundaries.

Each player starts with three snares. A snare holds one zombie. The area that owns the tile drains one point of health per occupied tick. The snare breaks after 30 seconds or as soon as the trapped zombie dies.

After wave eight, each gold crate gives its collector one turret. Players can carry up to two and place them behind barricades. Every area learns when a turret appears or disappears. A zombie targets a turret when it is closer than any living player. The area that owns a turret picks the nearest visible zombie within eight tiles. The zombie’s area applies the hit and credits the builder for a kill.

Each player carries up to six hand grenades. After wave 15, a grenade launcher adds six separate rounds. The firing area tracks each projectile until it lands, so a faster round can pass a hand grenade. Neighboring areas apply the blast once to their own targets.

A Lasher can reach over one row of walls. When a strike crosses a boundary, the area that owns the player checks for a second row before it applies the damage.

A Colossus has one identity and fills four tiles. It moves two tiles at once. It charges up to 12 tiles in one of eight directions and throws players aside. Each player takes damage once. The giant remembers whether it already broke through one fortified row. A second row stops the charge and dazes the giant, even when a different browser owns the next part of the arena. After a player hit or a miss, the giant acts again on its next normal turn. The browser checks that the whole footprint fits before it accepts a transfer from a neighbor. The wave gives this giant one place in the shared spawn order.

## Relationships

| Source | Target | Description | Technology |
| --- | --- | --- | --- |
| [src/regions/sector.ts](../../../../../../src/regions/sector.ts) | [src/regions/building.ts](../../../../../../src/regions/building.ts) | Checks building space | Personal supplies |
| [src/regions/sector.ts](../../../../../../src/regions/sector.ts) | [src/regions/waves.ts](../../../../../../src/regions/waves.ts) | Reports local totals | Team counters |
| [src/regions/sector.ts](../../../../../../src/regions/sector.ts) | [src/regions/state.ts](../../../../../../src/regions/state.ts) | Hands over an action | Transfer number |
