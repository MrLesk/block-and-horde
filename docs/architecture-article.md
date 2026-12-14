# Who runs the fight when 100 players join?

I wanted a zombie game I could send to a friend as a link. In **Block & Horde**, you get 15 seconds to build a camp together. Then the horde arrives. The whole fight runs in the players’ browsers.

We paused a local test with **100 automated players** and **1,378 zombies** on one Mac. The browser that opened the room could see 50 players. It had run **zero steps** of the fight.

![Thirteen colored areas from a paused 100-player match. Each label names the player whose browser runs that area.](article/zones.svg)

*Each label names the player running that area. P1 opened the room. Can you find P1 on the map?*

## How long can your camp survive?

There’s no last wave. The goal is to stay alive together for one more round. I wanted the players to decide what the battlefield looks like, so I gave them a crossroads, a few wooden walls and 12 planks to share.

A basic barricade costs two planks. That gives three friends a choice. Do you close the gap in the camp, or leave a way out for whoever goes after the next supply drop?

![Three teammates defend a camp. One covers a gap while a gold supply crate waits outside.](article/siege.png)

*You and your friends can shoot over your own walls. A crowd pressing against the same wall will break it faster.*

When the first Walkers reach the gap, your pistol can keep firing forever. Your faster gun has 60 rounds. You also have three grenades. A friend can run back through the gap while you cover them. Friendly fire is off.

The first wave sends 38 Walkers per player. With two friends that’s **114 zombies**. Suppose you’ve cleared half the wave when a fourth player joins. You have 57 left. The game adds 19, so you now face **76 Walkers**. If that friend leaves, the horde stays. The next wave uses the smaller team.

Every eight team kills earn a plank until your reserve is full. Clearing a wave gives you eight seconds to repair the damage. Survive the first wave and everyone gets a shotgun. After the second, you can build spike walls. By the fifth, you can line the road with blast walls and set off the whole row with one rocket.

![Walkers, Runners, Brutes, Armored zombies and Ravagers, in order of appearance.](article/horde.svg)

*A Walker on wave 30 is as slow as a Walker on wave one. What changes is the mix. A Runner can slip through a gap while a Brute tears down the wall beside it.*

If you go down, use the arrows to follow a surviving teammate. A friend can bring you back by staying close for two seconds without taking a hit. Survive the wave and everyone gets back up. If the last player falls, the run ends.

You can [play solo](https://blockandhorde.com/) or share an invite mid-wave. The [field guide](https://blockandhorde.com/#guide) shows what every zombie, weapon and wall can do.

That little gap in the wall gave me a multiplayer problem. If you spend the last two planks to close it just as your friend runs through, whose browser gets to decide what happens?

## Three friends, one game clock

Imagine you start a room and two friends scan your QR code. You’re player 1, or **P1**. Your browser has two jobs. As **room owner**, it welcomes players and assigns work. As **area owner**, it decides what happens on every tile of the arena.

A **step** is one update of the game rules. Thirty times a second the area owner moves the zombies, checks what got hit and works out which walls are still standing. Your friends send their controls and keep backup copies of the fight. In this small room, P1 checks whether the gap is still clear before placing your wall.

![The room service introduces three friends. P1 runs the area, while P2 and P3 exchange game data with P1 and keep backups.](article/friends.svg)

*Dotted lines carry room messages. Solid lines carry the game. Once the players connect, the two guests can close their setup connections.*

The invite points to a room service on Cloudflare. A small program called a Durable Object keeps track of the players in that room. It introduces their browsers over a **WebSocket**, a live connection to the service.

The browsers open **WebRTC** data channels to one another. Those carry controls, views and backup records. If a direct connection fails, a **TURN relay** can forward the encrypted traffic. Either way, the players’ devices run the fight. There’s no dedicated game server.

[Follow an invite through the system](https://blockandhorde.com/map?flow=join-a-friend)

## The twenty-first player

Picture two camps at opposite ends of the road. Your friend in the east needs to know immediately if their barricade breaks. Why should every zombie in the west wait for the same browser to finish that calculation?

The room owner normally runs the whole arena through 20 players. At 21, the game looks for enough capable browsers to divide the work. We split **one shared arena** into rectangles. Each has a single browser with the final say inside it. That’s **sharding**. Each of those browsers is an area owner, also called a coordinator.

![At 20 players the room owner runs the whole arena. With enough candidates, 21 players can use three owners. The 100-player test used thirteen.](article/growth.svg)

*The game aims for one area per eight players after a split, up to 100 areas. The actual count depends on who can do the work.*

### Where do you draw the lines?

A crowded intersection can cost more to run than half an empty highway. The game counts players and zombies on the map, then cuts it into smaller rectangles where there’s more work. This is why the areas in the [opening map](https://blockandhorde.com/architecture#top) are such different sizes.

Find P7’s wide purple rectangle along the bottom. Switch the [interactive map](https://blockandhorde.com/architecture#area-map) from **Players** to **Zombies**. That area has no players and 212 zombies. The small area run by P16 has 23 players and 83 zombies. Both need somebody to run them.

### Which browser gets each area?

First the room checks for a visible tab, a direct connection and two good performance readings. The starting limits are a round trip of at most 90 milliseconds and under 16 milliseconds of work. A slower phone can still join the game.

For each rectangle, the room gives each available candidate a score. A **hash** turns the room code, the top-left tile of the rectangle and the player number into a repeatable value. Distance from the rectangle lowers the score. The highest score wins. This is a form of **rendezvous hashing**.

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

Once the work moves, P1 can concentrate on managing the room and playing. That’s how the host in our test ran zero steps. The other 13 owners did the work.

![The Area map in a paused game. The room owner ran zero steps, with 39 of 39 backups up to date.](article/region-report.png)

*The actual pause screen from the test. Each of the 13 owners had three current backups. As room owner, press Shift+F8, pause and open Area map to inspect your own match.*

[See how a room splits](https://blockandhorde.com/map?flow=split-the-arena)

## What makes a change safe to show?

Imagine your team spends its last two planks on a barricade. It appears on screen. The browser running that street closes. If the replacement has an older copy of the game, you could lose the wall just as the horde arrives.

Before showing the wall, the owner sends a numbered record of the changes to its backups. A backup replies with the last record it saved in memory. With three backups, the owner waits for **two replies**. It keeps running the game while they travel.

![Backups A and B have record 8. After A leaves, B and C report. B still has record 8 and C has the older record 7.](article/quorum.svg)

*The owner and A both disappear. B and C can still recover the wall. Their records have different numbers, but B has the newest complete copy.*

This is a **quorum**, the minimum group needed to confirm a decision. Any two backups that answer during recovery will include at least one of the two that saved the wall. With only one or two backups, one reply is enough to show the change, but **all** the backups must report if the owner disappears.

### What if the browser freezes?

The game is written in TypeScript and runs as JavaScript. The page reads controls, draws the arena and talks to other players. A **Web Worker** runs the area and keeps any backups on a separate thread in the same browser. If the browser blocks workers, the same code runs on the page.

In a two-player test we kept the owner’s page busy for 700 milliseconds. The worker could still run the fight. The page couldn’t send the new records to the other player.

![The page stays busy for 700 milliseconds. The worker takes twelve steps in about 400 milliseconds, then waits for a backup.](article/clock.svg)

*Each green bar is one step. At 12 unconfirmed records, the worker waits. When the page starts sending again, the backup can catch up.*

After the replies arrived, we paused and compared the two copies. They matched.

## Two players, one crate

A gold crate drops outside the barricade. You have 52 health. So does your friend. The crate adds 25 health, replenishes supplies and gives you five seconds of rapid fire. It disappears in 12 seconds. You both leave cover.

![Two players leave their barricades for a gold crate while zombies close in from both sides.](one-crate.png)

*The first kill guarantees a drop. When another crate can appear, the odds are 2% for a Walker and 18% for a Ravager. The hard part is getting back inside.*

We set up this race with 32 simulated players. **You’re P10. Your friend is P9.** P1 opened the room. P4 runs the east side, where the crate landed. P3 runs the west.

![P9 starts on tile 41 in the west. The crate is on tile 42 in the east. P10 starts on tile 43, also in the east.](article/tiles.svg)

*Both of you start one tile away. Your claim stays in the east. Your friend’s claim has to cross the boundary.*

You both move at step 12. Each message takes one step per link in this experiment. [Try the replay](https://blockandhorde.com/architecture#replay). At each step we restore the same game twice, once without the room owner and once without the east owner.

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

**Step 14 has two possible winners.** The east has recorded your award. The west has saved your friend’s request. Lose the room owner and the east still holds the award. Lose the east and its backups still show an unclaimed crate. Your friend’s request wins during recovery.

At step 15, the backups have saved your extra health. You still see 52. At step 16, their replies reach the east owner, which sends the new view. At step 17, your health bar jumps to 77.

The game knows which claim reached the tile owner first. It can’t tell which finger moved first on two different devices.

[Follow the winning claim on the map](https://blockandhorde.com/map?flow=claim-a-crate&step=3)

## Running back across the border

You head west with 77 health. The screen scrolls past the barricade. Underneath, two different browsers have to agree on the exact moment you change hands.

Your own browser draws the game. One area owner supplies the view for your camera and forwards your controls. You stay connected to that browser even when another area takes responsibility for your character. In the example below, the camera, east and west each have their own browser.

![The camera browser forwards controls to the east and then the west. Both sides use transfer number 8 for departure and arrival.](article/crossing.svg)

*An example handoff. The east saves the departure before sending transfer 8. The west saves the arrival before replying. Repeating the message can’t create another player.*

The east tells the camera browser, “P10 is heading west.” The west later confirms, “I have P10.” This is **membership gossip**. Only the browsers handling that move need the news. A late message from crossing 7 can’t undo crossing 8.

The transfer includes health, supplies and the last control the east used. The west can hold new controls while the transfer is in flight. In the replay, P10 is between owners at step 26 and in the west at 28. Recover either step and you get exactly one P10 with all 77 health.

### How does it feel immediate?

Your browser **predicts** your movement as soon as you touch the stick or press a key. When a reply arrives, it starts with the confirmed position and plays back any newer controls. If a wall got in the way, you may see a small correction.

The camera asks for changes to **map blocks**, each seven tiles wide and six high. It asks for the screen plus a margin, even when a boundary runs through the middle. If you go down, the camera can follow a friend across the arena.

![A camera follows a living teammate. A light margin surrounds the visible map blocks. A separate block tracks the downed player.](article/watch.svg)

*The frame follows your friend. Your browser still gets updates about your own character, so the camera can return when you revive.*

Neighboring owners share positions near the edge so a zombie can chase you across it. A barricade across the line needs free space on both sides. The team also shares a wave count and a stock of planks. One area keeps the totals and lets other areas spend their share locally.

### Does everybody talk to everybody?

Up to 12 area owners can all connect directly. With more, the game puts the owners in rows of ten. A position in this grid tells you who can talk to whom. It tells you nothing about where a player is standing.

![The first three columns of the address book. P19 sends a message along the first row to P9. P9 passes it down the first column to P16.](article/route.svg)

*A possible route in the 100-player test. P19 and P16 have no direct link. P9 connects to both and can pass the message on.*

Each owner connects along its row and column, to its neighbors on the map and to its backups. The 13 owners in our opening map needed 61 links between them. Connecting every pair would take 78. Even with 100 owners, a message passes through at most one other owner while all links are working.

[Track a boundary crossing](https://blockandhorde.com/map?flow=cross-a-border) · [Build a wall across two areas](https://blockandhorde.com/map?flow=build-across-areas)

## When the host closes the tab

Losing an area owner can move just one rectangle to a new browser. Losing the room owner means the group needs somebody to welcome the next friend and organize the work.

The room owner checks in about every two seconds. Its permission to lead, called a **lease**, expires after 7.5 seconds without a confirmed check. Area owners also need fresh permission to advance. A laptop that wakes up after an outage can’t just start giving orders again.

![The remaining browsers reconnect, elect a room owner and check the saved copies before resuming the game.](article/election.svg)

*The room service gives the winner a new term number. Browsers reject instructions from an older term.*

Play can pause while the new owner checks the surviving records. If the group has grown too small, the room owner can combine the pieces into one area again.

There are limits. Backups live in memory. A solo player has the only copy. Losing too many browsers or contact with the room service for too long can end a match. Friends also have to trust one another. A player who changes the code running on their device can cheat.

[Watch the room choose a new owner](https://blockandhorde.com/map?flow=replace-the-host)

## Can you feel the delay?

We ran version 10 on one Mac. Automated players moved and fired over real local WebRTC connections in Chromium. We added 40 milliseconds to the round trip on each link, with up to 6 milliseconds of variation each way.

A **reply** tells you that the game counted your input. For each player we measured how long 95% of replies took. That’s their **p95**. The table shows the middle player’s result, with ten windows drawing the game. The other players ran the same rules without drawing.

| Players | Areas | Steps per second | Reply time |
| --- | ---: | ---: | ---: |
| 20 | 1 | 30 | 127 ms |
| 100 | 13 | 30 | 201 ms |

With 100 players in two camps, the slowest player got 95% of replies within 315 ms. When all 100 gathered in one crowd, the middle result was 193 ms and the slowest player’s figure was 254 ms.

The clock and the camera can run at different speeds. In the two-camp test, each area ran 30 steps per second. Players received between 15 and 19 camera updates per second.

### What changes at 200 players?

A middle result can hide a rough game for the slowest players. Our target was for at least 95% of players to have a p95 of half a second or less. That’s 190 people in a 200-player room.

![Reply time at the 95th percentile across players. With ten windows drawing at 200 players, the result crosses the 500 millisecond target.](article/latency.svg)

*Read each bar as the wait for a player near the slow end of the group. Views are windows drawing the game on the same Mac.*

| Players | Views | Near the slow end | Target |
| --- | ---: | ---: | --- |
| 20 | 10 | 132 ms | Met |
| 100 | 10 | 263 ms | Met |
| 200 | 2 | 258 ms | Met |
| 200 | 10 | 1,041 ms | Missed |

Both 200-player runs kept 25 areas at 30 steps per second for 30 seconds. With two windows drawing, even the slowest player got 95% of replies within 278 ms. With ten windows drawing, the middle player needed 652 ms. Backups fell behind and some cameras missed updates.

### And 1,000 players?

We ran 1,000 players and 100 areas in a single process. Six seconds of play took about 32 seconds to calculate. Three times we removed an area owner and checked that the surviving copies could rebuild the match.

![One player’s view of a crowded camp during a replay of a 1,000-player simulation.](article/crowd.png)

*One browser drawing a recorded view. A separate replay checked outgoing messages byte for byte, one browser at a time.*

That leaves a test I still want to run. Put friends on different phones, laptops and Wi-Fi networks. Let them choose where to build. Then see how long they can keep the same camp standing.

### Further reading

The two questions behind that first map come up in other systems too. [How ScyllaDB distributes data with tablets](https://www.scylladb.com/2024/06/17/how-tablets/) explores where to draw boundaries. [Grain placement in Microsoft Orleans](https://learn.microsoft.com/en-us/dotnet/orleans/grains/grain-placement) explores how to choose a machine for a job.

---

This article describes version 10 of the Block & Horde multiplayer protocol. [Play Block & Horde](https://blockandhorde.com/) · [Explore the architecture map](https://blockandhorde.com/map)
