# Balancing Block & Horde

The first wave should give a new player time to learn. By the time Brutes arrive, standing still with the starting pistol should be risky. A well-built camp, good aim and saving ammo for the right crowd should all help. Running out of cover to claim a gold crate should be worth the risk. Walkers stay slow for the entire run.

## Play the same fight again

Run these commands from the project root on Node 24. They run locally without browsers, a room or Cloudflare traffic.

```sh
npm run bench:balance
npm run bench:balance -- --out=tmp/reference.json
npm run bench:balance -- --against=tmp/reference.json --out=tmp/candidate.json --details=tmp/waves.json
```

The [earlier measurements](benchmarks/balance.json) predate single-square defenses. The current players react to Colossus charges. Record a fresh reference with the same strategies on both builds before comparing them.

The [test](../test/balance.mjs) starts a new game with the normal opening camp, ammo and defense supplies. It includes the time zombies take to reach the camp. Wave one starts immediately and the next wave starts as soon as the previous one clears. The only player actions are normal commands. The comparison checks that both runs use the same test code, players, strategies, seeds and time limits. A seed fixes the starting sequence of random choices. Different tactics can change what happens later.

| Strategy | What the players do |
| --- | --- |
| `pistol` | Stay at spawn and hold Space with the starting pistol. |
| `fort` | Do the same, with one player building and repairing a camp in the first ten seconds of each wave. When Lashers appear, start replacing single blocks with two fortified rows on each side. |
| `uzi` | Use the Uzi every wave, then fall back to the pistol when it runs dry. |
| `kit` | Use Space, change equipment as crowds approach and throw grenades into groups. |
| `camp` | Use the same equipment decisions as `kit` and the same builder as `fort`. |
| `manual` | Use the same equipment decisions, aim at a visible target five times a second and allow a small aiming error. |
| `move` | Aim manually and try to run in a square. Obstacles and crowding can push the route off course. |
| `loot` | Use the same weapons and aim as `kit`. One player runs for nearby gold crates and tries to return to the center. |
| `manual-loot` | Try the same supply runs with manual aim. |

The player collecting crates looks for one within 16 cells when the boost has a second or less left, or when health drops to 50 or less. That player skips crates too far away to reach in time. Running straight toward a crate can leave the player stuck behind a wall or a group of zombies. On seeing a nearby charge warning, the runner tries to step sideways before continuing toward the crate. The stationary players stay at spawn even when a Colossus charges.

The default comparison uses one, two and four players with seeds 1, 42 and 12345. Each team stops on defeat, after 18 clears or after 180 seconds in one wave. A timeout counts only the waves already cleared. The time limit belongs to the test. Real matches are endless.

## Continuous waves around the team

Wave one starts on the first step. Each new horde starts walking in as soon as the previous fight ends. Players can use that travel time to build. The reminder lasts 2.6 seconds and never stops play.

Zombies usually start 26–32 tiles from the closest living player. Diagonal steps count as one tile. Once at least three quarters of an area lies within 32 tiles of a player, it stops spawning zombies inland. This keeps mobs out of the gaps between evenly spaced players. If no area has a preferred spot, zombies use the safest open map edges. They wait for other zombies to move before reusing a full lane.

Across seeds 1 through 20, a solo player who stood at camp and held Space with the starting pistol fired the first shot after **10.2 to 11.7 seconds**. Wave two started after **28.0 to 29.1 seconds**. Going out to meet the horde shortens that wait.

All 81 runs finished without a timeout. With the pistol alone, the solo player cleared an average of 2.3 waves. Adding a camp raised that to 6.7. With the full kit, the same comparison went from 9.3 to 10.7 waves.

## Earlier results before continuous waves

The table shows mean waves **cleared**. A player who loses on wave four cleared three waves. Each cell compares the [previous game](benchmarks/balance-before.json) with the [updated game](benchmarks/balance.json) across three seeds.

| Strategy | Solo | Two players | Four players |
| --- | ---: | ---: | ---: |
| Pistol | 5.7 → 3 | 6 → 2.7 | 7 → 2 |
| Pistol with a camp | 9 → 5 | 8 → 5.3 | 8.7 → 4.7 |
| Uzi and pistol | 6.3 → 5 | 7 → 5 | 7.7 → 5 |
| Full kit | 13 → 9.7 | 15 → 10.7 | 17.3 → 12.7 |
| Full kit with a camp | 14 → 10.7 | 15 → 11.7 | 18 → 13 |
| Manual aim | 11.3 → 9 | 13 → 10.7 | 15.7 → 12 |
| Moving with manual aim | 9.3 → 9.3 | 9.7 → 9.3 | 12 → 9.7 |
| Full kit with supply runs | 13 → 12.3 | 15 → 13.3 | 17.3 → 17.3 |
| Manual aim with supply runs | 11.3 → 12.3 | 13 → 13.3 | 15.7 → 14.7 |

**Is it worth leaving cover?** In the new solo runs, the player who stayed at spawn cleared 9.7 waves with the full kit. The same strategy with extra walls cleared 10.7. Running for crates raised the average to 12.3, with 42 pickups in three runs. With manual aim the average rose from 9 to 12.3. Changing position also changes where the horde goes. These results measure the whole tactic, including movement.

The old runs included 12 timeouts in 81 games. The new runs had none. The same groups recorded 664 revives before and 33 after. A player who has just been bitten or revived now needs to recover before helping someone else. The new teams also play fewer waves, so the revival totals cover different amounts of play.

For larger groups, the [earlier](benchmarks/balance-groups-before.json) and [updated](benchmarks/balance-groups.json) runs use the same seeds and the full kit. All twelve runs cleared four waves. The last column measures combat time on wave four.

| Players | Wave one in both builds | Wave four zombies | Mean wave four time |
| ---: | ---: | ---: | ---: |
| 10 | 380 | 780 → 689 | 31.6 s → 21.7 s |
| 100 | 3,800 | 7,800 → 4,779 | 90.7 s → 59.6 s |

These are game-time measurements from scripted play. The large groups took no hits over these four waves. They coordinated perfectly at spawn. Real groups may split up, need more time to aim or use their ammo differently. The [browser tests for this update](benchmarks.md#balance-and-gold-crates) measure frame times, network delays and recovery.

## What to check when tuning

- **Weapons.** The pistol can clear the first wave. The Uzi and the minigun can hit two targets in a line. The Uzi does more damage per hit. The shotgun covers a close group with seven separate pellets. The sniper fires once per second and hits up to eight zombies in a line for five damage each. Ammo is personal. Each weapon’s starting amount is its carry limit for crate pickups, team rewards and wave refills. Firing stops during breaks.
- **Grenade launcher.** Clearing wave 15 unlocks a six-round drum. Each round lands after 10 steps (one third of a second). Manual fire takes 8 steps between shots and auto-fire takes 12. A blast deals 6 damage within 4 tiles. All six hits leave an undazed Colossus with 4 HP. Aim over cover and move the landing mark between shots. Wave clears and personal crate pickups each replace two rounds.
- **Crates.** Moving within 16 game pixels of a crate collects it. A tile is 12 pixels wide, so players can pick one up by passing in the next row. Every kill source can trigger a drop. The first kill is guaranteed. Later kills use the [chance for each zombie](../README.md#zombie-waves). The minimum gap in seconds is eight divided by the square root of the wave's peak player count. The number of active crates is limited to that count plus two, up to 16. The drop check uses the zombie ID and the existing random seed, so a drop does not change the sequence of spawns.
- **Armor.** Players start with none. Personal pickups 1, 3 and 6 raise the limit to 10, 20 and 30 points. Each crate fills the collector’s armor to its current limit, even if the vest broke. Each point absorbs one damage before health. A hit still interrupts a rescue. Clearing a wave or reviving keeps the level and gives no armor points. A new match resets it.
- **Building.** Each player starts with 16 barricades and 12 fortified walls. You can surround a 5×5 space with 14 barricades and 10 fortified walls. After wave 2, players get 8 spike walls. After wave 4, they get 4 blast walls. Each wave you clear and each gold crate you collect adds 6 barricades, 2 fortified walls and 1 of each unlocked spike or blast wall, up to the starting amounts. Only the player who collects a crate gets the defense refill. Every 10 personal kills also earn 1 barricade, up to 16.
- **Snares.** Start with 3. Each wave or gold crate restores 1 up to that limit. A snare holds one zombie and stops its attacks. It loses 1 of its 900 HP per occupied tick. At 30 ticks per second it breaks after 30 seconds, or immediately if the zombie dies. Only unused snares can be salvaged.
- **Turrets.** Everyone starts with zero, including late joiners. After wave 8, only the player who collects a gold crate gets 1 turret, up to 2 carried. Clearing a wave gives no turrets. A turret has 24 HP. One Brute strike destroys it, so put a barricade between it and the horde. It fires twice per second at the nearest visible zombie within 8 tiles, dealing 1 damage per shot. Solid scenery blocks its shots. It fires over defenses, ignores teammates and uses no player ammo. Its kills count toward the builder’s next barricade.
- **Repairs.** One matching defense restores a damaged wall or turret to full health. Only intact defenses return to your supply when removed. A spike wall breaks on the tenth hit from a lone Walker. Those kills earn a barricade, so they cannot keep the spike wall repaired forever. Blast walls trigger on hit and cannot be repaired.
- **Zombies.** The [roster](../README.md#zombie-waves) has fixed stats. Only counts and proportions change. Nearby walls remain targets. A distant zombie can walk around an abandoned section if the detour adds at most eight cells.
- **Team size.** Each player adds 38 walkers to wave one. Later waves add the solo increase per player up to six players. Above six, the game multiplies that increase by the square root of six times the team size, rounded down after multiplication. A new peak adds its proportional share of the remaining fight, with a minimum of four. Replacing a player at the previous peak adds nothing. The next wave uses the players still present.
- **Consistency.** All players need the same simulation rules. When a change gives different outcomes for the same commands, update [the game version](../src/version.ts). Existing online rooms keep their version. A player joining with a different version gets a refresh message.

The detailed output records drops, pickups, ammo use, peak active zombies, wall breaks, hits, revives, kills, health, remaining defenses and duration for each wave. A higher number of clears can mean the game became easier. Check whether building and switching gear still help, and try the result with friends before treating these numbers as a measure of fun.

Run `npm run test:loot` to check the phone controls and a real browser room locally. A guest joins while a crate is on the ground and claims it. A third player joins during rapid fire. The test compares all three games, closes the original host and checks both remaining copies as the boost runs out.
