# How we built a peer-to-peer multiplayer game that scales with its players

I wanted to send friends a link, build a camp together and see how many waves of zombies we could survive. Anyone with the link could join, even halfway through a wave.

We had a place to host **Block & Horde** and a way to introduce browsers to each other. How could we build a decentralized multiplayer game where the players’ own devices **share the work of running one arena** over WebRTC without a dedicated game server?

![Three browsers each run a different stretch of the same road, with a camp in the middle.](article/shared.svg)

*In a busy room, one browser can run the camp while two others run the streets on either side. Everyone plays in the same world.*

## Build while the zombies approach

You and two friends land at a crossroads with a few wooden walls. You each start with 16 barricades and 12 fortified walls. Each one fills a square. The first zombies are already walking toward you. You can build as they approach.

I wanted the players to shape the battlefield. The first decision is whether to close the gap in the camp or leave an escape route.

![Three friends defend a camp while a gold supply crate waits outside.](article/siege.png)

*Shots fly over walls. With friendly fire on, a rocket that hits a zombie just outside your camp can blow a hole in the barricade.*

The first wave sends 38 Walkers per player. With two friends that’s **114 zombies**. Your pistol never runs out of ammo. Your faster gun has 60 rounds. You also have six hand grenades.

Suppose a fourth player joins when half the wave is gone. You have 57 Walkers left. The game adds 19, so the four of you face **76 Walkers**. If that friend leaves, the horde stays. The next wave uses the smaller team.

Every ten zombies you kill earn you a barricade until you have 16. Anyone can fully repair a damaged wall with one spare of the same type. Only the builder can take it apart. An intact wall goes back into the builder’s supply if there’s room. As soon as a wave ends, your supplies refill and the next horde starts walking in. That gives you time to repair the damage. Everyone gets a shotgun after the first wave. By the fifth, you can line the road with blast walls and set off the whole row with one rocket.

You also start with three snares. A snare holds one zombie for 30 seconds. You can shoot the zombie while it is stuck. If you kill it, the snare breaks immediately.

After you clear wave eight, you can find turrets in gold crates. Put one behind a barricade. It can shoot over the wall, and a single hit from a Brute would destroy it out in the open. You still get credit for each kill when you leave camp to help a friend.

Clear wave 15 and everyone gets a grenade launcher. Its six rounds fly over cover. A round stays with the area that fired it until it lands, even if you have already run into another area. Each area in the blast checks its own targets.

![All eight zombies, from the Walker in wave one to the Ravager in wave twelve.](article/horde.svg)

*A Walker on wave 30 is as slow as a Walker on wave one. What changes is the mix. A Runner can slip through a gap while a Brute tears down the wall beside it.*

A Lasher can reach three tiles and flick its tentacle over one row of barricades. Build a second row or step out of reach. A Bloater bursts when it dies and can take a whole group with it. Stay more than three tiles away or you can lose 30 HP, even with friendly fire off. In wave ten, a Colossus arrives. It takes up four tiles. When a red lane appears, step sideways. The giant can charge up to 12 tiles in eight directions, including diagonally. It throws players aside and keeps going. Each player can take 70 damage once per charge. The giant smashes through one fortified row. A second row stops it and leaves it dazed. When stars appear over its head, you have three seconds to deal double damage.

That charge can start on one browser and finish on another. When the giant crosses a boundary, the next browser gets its target, the time left until its next step and whether it has already broken through a fortified row. If the hit throws you into another area, the browser that takes over also needs to know which giant hit you and how far you still have to travel. That way you land in the right place and the final slam can’t hit you twice.

If you fall, the camera stays with you for four seconds before switching to a surviving teammate. A small arrow guides a friend to you. Staying close for two seconds without taking a hit brings you back. Clear the wave and everyone gets back up. When the last player falls, the run ends.

[Play a round](https://blockandhorde.com/) · [Meet the horde in the field guide](https://blockandhorde.com/#guide)

## Who decides whether the wall goes up?

You place your last barricade to close the gap. At the same moment your friend tries to run through it. Your browser thinks the gap is empty. Your friend’s browser thinks they’re already standing there. You need one answer before the zombies arrive.

A dedicated game server could make that decision for everyone. We needed the match to run on the devices already in the room. Our first rule was simple. **For any part of the map, exactly one browser gets the final say.**

### Getting three friends into the same room

You open a room. Two friends scan your QR code. You’re player 1, or **P1**. Your browser starts with two jobs.

As **room owner**, it welcomes players and assigns work. As **area owner**, it runs the game rules for the entire arena. Each update of those rules is a **step**. Thirty times a second P1 moves the zombies, checks what got hit and decides whether that gap is clear enough to build on.

![The room service introduces three friends. P1 runs the area, while P2 and P3 exchange game data with P1 and keep backups.](article/friends.svg)

*Dotted lines carry room messages. Solid lines carry the game. Once the players connect, the two guests can close their setup connections.*

The invite points to a room service on Cloudflare. A small program called a Durable Object tracks who belongs to the room. It introduces the browsers over a **WebSocket**, a live connection to the service.

The browsers then open **WebRTC** connections to each other. That’s the peer-to-peer part. P2 and P3 send their controls to P1. P1 sends back what each player can see. The other browsers also keep backup copies of the game.

Pick a survivor and P1 shares that choice with your teammates alongside your name. Every browser already has the artwork, so only the name of the preset travels over the connection. With **Auto**, each browser picks the same look for you from your player number.

Some networks block a direct connection. In that case a **TURN relay** forwards the encrypted messages. The same browser still decides whether the wall goes up.

[Follow an invite through the system](https://blockandhorde.com/map?flow=join-a-friend)

## How we split one arena across browsers

Now picture two camps at opposite ends of the road. Every extra player brings more zombies. As long as P1 runs both camps, a busy street in the west can delay the moment a player in the east learns their wall has broken.

We can give each street its own area owner. One browser can handle the east while another handles the west. They only need to agree on events that affect both, like a player crossing the road. Dividing the work this way is called **sharding**. In the code, an area owner is also called a coordinator.

![At 20 players the room owner runs the whole arena. With enough candidates, 21 players can use three owners. A 100-player room can use thirteen.](article/growth.svg)

*The game normally keeps one area through 20 players. After a split it aims for one area per eight players, up to 100 areas. The actual count depends on who can do the work.*

### Where do you draw the lines?

A crowded intersection can cost more to run than half an empty highway. The game counts players and zombies across the map. It makes smaller rectangles where there’s more work. This lets two nearby players share a firefight even when different browsers run the two sides of the street.

Imagine a border between the camp wall and a supply crate. Even a short run for supplies now means transferring your character between browsers twice, once on the way out and once on the way back.

Once the arena is split, a crowd gathering at the camp won’t move a border on its own. When a growing room needs more areas, each area owner [compares possible borders](https://github.com/MrLesk/block-and-horde/blob/cb6bf82e6ce178e4c3b2eca8193342139dfe370f/src/regions/resize.ts#L61-L86). The busiest areas split first. If two options divide the work about equally, we favor the one with fewer players along it.

### Which browser gets each area?

At 21 players the room looks for enough capable browsers to split. It checks for a visible tab, a direct connection and two good performance readings. The starting limits are a round trip of at most 90 milliseconds and under 16 milliseconds of work. A slower phone can still join the game.

For each rectangle the room gives each available candidate a score. A **hash** turns the room code, the top-left tile of the rectangle and the player number into a repeatable value. We lower the score for each tile between the player and the rectangle. The highest score wins. This is a form of **rendezvous hashing**.

<details>
<summary>Try the score with two browsers</summary>

Take the top-left rectangle in a room called ABC234. The hash gives P2 a starting score of 0.389 and P3 a score of 0.897. Each tile of distance costs one twelfth of a point.

| Candidate | Starting score | Tiles away | Final score |
| --- | ---: | ---: | ---: |
| P2 | 0.389 | 0 | 0.389 |
| P3 | 0.897 | 7 | 0.314 |

P2 wins. The distance penalty is large enough to put the nearer player ahead. In this example both browsers already passed the speed checks.

</details>

Before moving a boundary, the browsers open the new connections, briefly stop movement and finish the transfers already on the way. A busy room owner can ask for a split as early as eight players after three poor readings. A room that split at 21 normally merges again at 16. One friend reconnecting won’t keep redrawing the map.

[See how a room splits](https://blockandhorde.com/map?flow=split-the-arena)

## Who runs the fight when 100 players join?

To see where the work went, we started a match with **100 automated players** on one Mac. All 100 were in the lobby before the fight began. The game could divide the map from the very first step.

We paused with **1,378 zombies** in the arena. P1’s screen showed 50 players. How many steps of the fight had P1 run since the start of this match?

**Zero steps.** P1 handled the room. Thirteen other browsers ran the fight.

![Thirteen colored areas from the paused 100-player match. Each label names the player whose browser runs that area.](article/zones.svg)

*Each label names the browser running that area. Try switching from Owners to Players to Zombies. The boundaries stay put.*

Look at P7’s purple rectangle along the bottom, second from the left. It has **no players and 212 zombies**. P16’s smaller area has **23 players and 83 zombies**. A browser can run a street even when its own player is somewhere else.

![The Area map in a paused game. The room owner ran zero steps, with 39 of 39 backups up to date.](article/region-report.png)

*The pause screen from that test. As room owner, press Shift+F8, pause and open Area map to inspect your own match.*

### Does everybody talk to everybody?

If every pair of 100 players opened a connection, we’d have 4,950 links. A player with no area to run only needs one gameplay connection, to the browser that supplies their view.

Up to 12 area owners can all connect directly. With more, the game puts the owners in rows of ten. A position in this grid tells you who can talk to whom. It’s separate from the geography of the arena.

![The first three columns of the grid. P19 sends a message along the first row to P9. P9 passes it down the first column to P16.](article/route.svg)

*A possible route in the 100-player test. P19 and P16 have no direct link. P9 connects to both and can pass the message on.*

Each owner connects along its row and column, to its neighbors on the map and to its backups. Even with 100 owners, a message passes through at most one other owner while all links are working.

Connecting every pair of owners would take 78 links. The 13 owners in this match needed 61 links between them. Add one link for each of the other 87 players and the game needs **148 gameplay links** for the whole room. We count the connections used to manage the room separately.

## How we keep a wall from disappearing

Each of the 13 owners in the test had three up-to-date backups. That’s the **39 of 39** on the pause screen. Why spend so much effort copying a game that changes 30 times a second?

Imagine you place your last barricade. It appears on screen. The browser running that street closes. If the replacement has an older copy of the game, you could lose the wall just as the horde arrives.

Before showing the wall, the owner sends a numbered record of the changes to its backups. A backup replies with the last record it saved in memory. With three backups, the owner waits for **two replies**. It keeps running the game while they travel.

![Backups A and B have record 8. After A leaves, B and C report. B still has record 8 and C has the older record 7.](article/quorum.svg)

*The owner and A both disappear. B and C can still recover the wall. B has the newest complete copy.*

We know A and B saved the wall. Pick any two backups to recover the game. Your pair has to include A or B. That overlap is why two replies are enough.

A group large enough to confirm a decision is called a **quorum**. With only one or two backups, one reply is enough to show the change, but **all** the backups must report if the owner disappears.

### What if the browser freezes?

The game is written in TypeScript and runs as JavaScript. The page reads controls, draws the arena and talks to other players. A **Web Worker** runs the area and keeps any backups on a separate thread in the same browser. If the browser blocks workers, the same code runs on the page.

In a two-player test we kept the owner’s page busy for 700 milliseconds. The worker could still run the fight. The page couldn’t send the new records to the other player.

![The page stays busy for 700 milliseconds. The worker takes twelve steps in about 400 milliseconds, then waits for a backup.](article/clock.svg)

*Each green bar is one step. At 12 unconfirmed records, the worker waits. When the page starts sending again, the backup can catch up.*

After the replies arrived, we paused and compared the two copies. They matched.

## Two players, one crate

A gold crate lands between you and a friend in a gap in the camp. You each have 52 health. Whoever reaches it first gets 25 health, a big ammo refill, one wave’s refill of unlocked walls and snares and five seconds of rapid fire. The first crate you collect gives you 10 armor. The third raises your limit to 20 and the sixth to 30. Each crate refills your armor. After wave eight, the winner also gets one turret. Everyone else gets a few rounds. Each supply stops at its carry limit. In 12 seconds the crate will disappear.

![Two players stand on either side of a gold crate between the camp walls.](one-crate.png)

*The first kill guarantees a drop. A Walker has a 2% chance and a Ravager has an 18% chance when the usual timer allows it. A quick streak can earn two extra crates.*

We set up this race with 32 simulated players. **You’re P10. Your friend is P9.** The line between two areas runs right beside the crate.

![P9 starts on tile 41 in the west. The crate is on tile 42 in the east. P10 starts on tile 43, also in the east.](article/tiles.svg)

*Both of you start one tile away. The east browser decides who gets the crate because it runs tile 42.*

**If everyone stays connected, you win.** You both move at step 12. Your claim reaches the east browser first. Your friend’s claim has to travel from the west. Each link takes one step in this experiment.

The interesting part is what happens if a browser disappears before you see the result.

### What survives a disconnect?

[Try the replay](https://blockandhorde.com/architecture#replay) from step 12. The heart shows what you see in the uninterrupted game. Below it are two separate tests. At the selected step we restore the match once without the room owner, then start over and restore it without the east owner. The rows show how much health you and your friend have after each recovery.

| Step | Location of player 10 | Health shown to 10 | Room owner leaves | East owner leaves |
| ---: | --- | ---: | --- | --- |
| 12 | east | 52 | Crate available | Crate available |
| 13 | east | 52 | Crate available | Crate available |
| 14 | east | 52 | Player 10 gets 77 | Player 9 gets 77 |
| 15 | east | 52 | Player 10 gets 77 | Player 10 gets 77 |
| 16 | east | 52 | Player 10 gets 77 | Player 10 gets 77 |
| 17 | east | 77 | Player 10 gets 77 | Player 10 gets 77 |
| 26 | in transit | 77 | Player 10 gets 77 | Player 10 gets 77 |
| 28 | west | 77 | Player 10 gets 77 | Player 10 gets 77 |

**Step 13.** The east browser has calculated the award. It hasn’t written it into a record yet. Both tests rebuild the match from records, even when the east browser survives. Both still find the crate on the ground.

**Step 14.** The east has recorded your award. The west has saved your friend’s request. Lose the room owner and the east still holds the award. Lose the east and its backups still show an unclaimed crate. Your friend’s request wins during recovery.

**Steps 15 to 17.** At 15, the backups have saved your extra health. You still see 52. At 16, their replies reach the east owner, which sends the new view. At 17, your health bar jumps to 77.

That gap is deliberate. By the time the game shows you the extra health, you keep it in both tests. The game knows which claim reached the tile owner first. It can’t tell which finger moved first on two different devices.

[Follow the winning claim on the map](https://blockandhorde.com/map?flow=claim-a-crate&step=3)

## Running back across the border

You head west with 77 health. Your screen scrolls past the barricade. Two browsers have to agree on the moment you change hands.

**Your browser** draws the scene and sends your controls. In this race, the **east browser** has two jobs. It runs your character and supplies the updates for your camera. When you cross the line, the **west browser** takes over your character. The east keeps supplying your view, so your browser can stay connected to the same place.

![Read from top to bottom. Your browser sends controls to the east. The east transfers the player to the west, then forwards new controls and continues supplying your view.](article/crossing.svg)

*The arrows show messages between browsers. The west saves the arrival before replying. Repeating the transfer can’t create another player.*

Sometimes a third area owner supplies the camera view. In that case the east tells it, “P10 is heading west.” The west later confirms, “I have P10.” This is **membership gossip**. Only the browsers handling that move need the news. Each crossing has a number, so an old message can’t send you back to the wrong side.

The transfer includes health, armor, your crate count, supplies and the last control the east used. The west can hold new controls while the transfer is in flight. In the replay, P10 is between owners at step 26 and in the west at 28. Recover either step and you get exactly one P10 with all 77 health.

### How does it feel immediate?

Your browser **predicts** your movement as soon as you touch the stick or press a key. When a reply arrives, it starts with the confirmed position and plays back any newer controls. If a wall got in the way, you may see a small correction.

The camera asks for changes to **map blocks**, each seven tiles wide and six high. It asks for the screen plus a margin, even when a boundary runs through the middle. If you go down, you see the fight around you for four seconds. Then the camera follows a friend, even across the arena. A quick revive cancels the countdown.

![A camera follows a living teammate. A light margin surrounds the visible map blocks. A separate block tracks the downed player.](article/watch.svg)

*The frame follows your friend. Your browser still gets updates about your own character, so the camera can return when you revive.*

The **minimap** shows the whole arena. About twice a second each owner checks which tiles hold players or walls. A single red dot can stand for several distant zombies in a four-by-four square. This lets you spot a horde approaching a friend’s camp without downloading the whole fight.

Expand the minimap into **bird view** to see who is moving, firing or building. The camera gets each teammate’s number, health and recent action. Your character stands still and can take damage. When you mark a point to attack or defend, the room shares that signal with your team for ten seconds.

Neighboring owners share positions near the edge so a zombie can chase you across it. If you build on the other side of the line, the owner of the square you picked checks that it’s free. It handles requests in order so two players can’t build there at once.

Your supplies travel with your character. Suppose you try to place your last barricade across a border. The browser running your area sets it aside. The area that owns the square decides who gets to build. If your friend claimed it first, the unused barricade comes back to you, even if you have moved again.

Shared ammo from a crate travels differently. One area sends a single pickup notice to each of the others. Each area adds a few rounds to its own players’ unlocked guns. Your character carries a count of the pickups already credited, so crossing a border during the award still pays you once.

[Track a boundary crossing](https://blockandhorde.com/map?flow=cross-a-border) · [Place a block in the next area](https://blockandhorde.com/map?flow=build-across-areas)

## When the host closes the tab

Losing an area owner can move just one rectangle to a new browser. Losing the room owner means the group needs somebody to welcome the next friend and organize the work.

The room owner checks in about every two seconds. Its permission to lead, called a **lease**, expires after 7.5 seconds without a confirmed check. Area owners also need fresh permission to advance. A laptop that wakes up after an outage can’t just start giving orders again.

If the host leaves, registered guest browsers reconnect to the room service and vote automatically. Each reports how far its game has advanced and whether it can take over. The room service chooses a new room owner. Nobody has to click anything.

![The remaining browsers reconnect, elect a room owner and check the saved copies before resuming the game.](article/election.svg)

*The room service gives the winner a new term number. Browsers reject instructions from an older term.*

Play can pause while the new owner checks the surviving records. If the group has grown too small, the room owner can combine the pieces into one area again.

Refreshing the tab uses the same handoff. A friend can take over as host while you reload. The address identifies the match, and your tab keeps a private ticket to reclaim your character. Sharing the address lets a friend join as a new player. Starting another match changes the address for everyone.

When you’re alone, there’s no teammate to send the game back. Your tab saves a copy as the page closes and reads it on refresh. This works without writing the game to a server.

There are limits. Team backups live in memory. A solo player has the only copy. Losing too many browsers or contact with the room service for too long can end a match. Friends also have to trust one another. A player who changes the code running on their device can cheat.

[Watch the room choose a new owner](https://blockandhorde.com/map?flow=replace-the-host)

## One score for the whole team

The last player falls. Your screen might show just one corner of the map. Where does the full list of players come from?

A 21-player match might be running in three areas. Your camera may see just two people. Sorting the players on your screen would miss most of the team.

When the host pauses or the game ends, each area sends one list of player numbers, kills, blocks built and crates collected. A player crossing a border can appear in both lists. Adding the two entries would double the score. Each counter only goes up during a match, so the host keeps the higher value for each one. The host sends the merged table to everyone before closing the area connections. You can still sort the results after the host leaves.

The room already knows who joined and who left. The host at the end pairs that list with the final wave, team kills and time survived. People watching after they died still count. When the host changes, the new host inherits the same run ID. A rematch gets a new one.

What if you leave while you’re still alive? From wave 1, the last player leaving also ends the run. In co-op the room waits to see if someone takes over. In solo play, going back to the menu saves straight away. Closing the tab sends a short message if the browser has time. The site waits 15 seconds so a refresh can cancel that save. Restarting discards the run.

The host sends the result through its existing connection to the room service. A solo player gets a signed start time and sends the result straight to the site. Both paths use the same checks, including whether the reported waves could have produced that many kills. They cannot prove that a modified browser played fairly.

[The leaderboard](https://blockandhorde.com/#leaderboard) keeps the best 1,000 games in Cloudflare D1, a hosted SQL database. The site reads the top 100 by wave, then team kills. Earlier finishes win exact ties. The database keeps the final player list with each result. The public query returns the host’s name, team size and game stats. The fight can continue even if the scoreboard goes offline.

[Follow a score to the leaderboard](https://blockandhorde.com/map?flow=save-a-score)

## What we learned from the load tests

A smooth game clock can hide a slow reply. We measured both.

We ran version 10 on one Mac. Automated players moved and fired over real local WebRTC connections in Chromium. We added 40 milliseconds to the round trip on each link, with up to 6 milliseconds of variation each way.

A **reply** tells you that the game counted your input. For each player we measured how long 95% of replies took. That’s their **p95**. The table shows the middle player’s result. Ten browser windows drew the game. The others ran the same rules without drawing.

| Players | Areas | Steps per second | Reply time |
| --- | ---: | ---: | ---: |
| 20 | 1 | 30 | 127 ms |
| 100 | 13 | 30 | 201 ms |

With 100 players in two camps, the slowest player got 95% of replies within 315 ms. When all 100 gathered in one crowd, the middle result was 193 ms and the slowest player’s figure was 254 ms.

The clock and the camera can run at different speeds. In the two-camp test, each area ran 30 steps per second. Players received between 15 and 19 camera updates per second.

### What changes at 200 players?

A middle result can hide a rough game for the slowest players. Our target was for at least 95% of players to have a p95 of half a second or less. That’s 190 people in a 200-player room.

![Reply time at the 95th percentile across players. With ten windows drawing at 200 players, the result crosses the 500 millisecond target.](article/latency.svg)

*Each bar shows the reply time near the slow end of the group. Views are windows drawing the game on the same Mac.*

<details>
<summary>See the exact times behind the chart</summary>

| Players | Views | Near the slow end | Target |
| --- | ---: | ---: | --- |
| 20 | 10 | 132 ms | Met |
| 100 | 10 | 263 ms | Met |
| 200 | 2 | 258 ms | Met |
| 200 | 10 | 1,041 ms | Missed |

</details>

Both 200-player runs kept 25 areas at 30 steps per second for 30 seconds. With two windows drawing, even the slowest player got 95% of replies within 278 ms. With ten windows drawing, the middle player needed 652 ms. Backups fell behind and some cameras missed updates.

### And 1,000 players?

We ran 1,000 players and 100 areas in a single process. Six seconds of play took about 32 seconds to calculate. Three times we removed an area owner and checked that the surviving copies could rebuild the match.

![One player’s view of a crowded camp during a replay of a 1,000-player simulation.](article/crowd.png)

*One browser drawing a recorded view. A separate replay checked outgoing messages byte for byte, one browser at a time.*

### What scales, and what still costs us?

We can add people without asking the first player’s laptop to run every street. The price is extra work at the boundaries. Every handoff needs a record. Every confirmed wall needs a surviving copy. And if everyone crowds into one camp, their browsers still have to draw that crowd.

The test I want to run next is the one that made me start building this. Give friends on different phones, laptops and Wi-Fi networks the same link. Let them decide where to leave that gap in the wall. Then see how long they can keep the camp standing.

### Further reading

[How ScyllaDB distributes data with tablets](https://www.scylladb.com/2024/06/17/how-tablets/) explores where to draw boundaries as a database grows.

In [Repartitioner-Rebalancer Coexistence](https://www.ledjonbehluli.com/posts/orleans_repartioner_rebalancer_coexistence/), Ledjon Behluli explains why spreading work evenly across machines can lead to more network traffic. Microsoft Orleans tracks which parts of an app talk to each other most often so it can keep them on the same machine. We use player positions to estimate where a border would cause extra transfers.

---

This article describes version 40 of the Block & Horde multiplayer protocol. [Play Block & Horde](https://blockandhorde.com/) · [Explore the architecture map](https://blockandhorde.com/map) · [View the source on GitHub](https://github.com/MrLesk/block-and-horde)
