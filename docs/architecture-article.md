# Who gets the crate when the host closes the tab?

*How Block & Horde runs a co-op zombie game in the players’ browsers and keeps a match alive when its creator leaves.*

The first zombie your team kills in [Block & Horde](https://blockandhorde.com/) drops a gold crate. You have 12 seconds to get to it. A friend runs out from behind the barricade just as you do. You reach the crate together.

Then the person who started the game closes their laptop.

![A three-player match seen by player 2. A gold crate lies between you and player 3, just outside the barricades.](one-crate.png)

Who got the crate? There’s a second question that matters just as much. **Does the surviving game still remember the pickup?**

We can answer both questions by following one move through the game.

## One arena, many copies

Block & Horde is a browser game with no dedicated game server. The same TypeScript code runs the battle in solo and co-op. Every player keeps a copy of the whole arena in memory, including the walls, the zombies, the supplies and the countdown on that crate.

The host’s browser takes on one extra job. It decides which commands belong to each step of the game. We call this browser the **coordinator**. Another player can take over because they already have a copy of the battle.

The game takes 30 steps per second. At the start, everyone gets the same ordered list of players and the same **seed**, a number that gives each browser the same sequence of random choices. The rules use whole numbers for positions and timers. Give two copies the same inputs on the same steps and they should reach the same result. This property is called *determinism*.

A thousand zombies can change direction without anyone sending a thousand new positions. On an 84 by 60 grid, each browser works out how far cells are from living players. The whole horde shares this map of distances. A second map helps zombies find short routes around walls left behind by a moving team.

The browser draws the action separately on a 2D canvas. A fast display can show several frames between steps without making the zombies run faster.

## What goes through Cloudflare?

An invite contains a six-character room code. On the public site, a Cloudflare Worker uses it to find a **Durable Object**, a small service for that room. Each browser keeps a connection called a WebSocket open to the service. The service introduces the players, tracks membership and chooses a replacement if the coordinator leaves.

The browsers use **WebRTC** data channels to exchange game messages. They try a direct connection first. If the network blocks it, Cloudflare’s **TURN** service can relay the traffic. The room service never sees the stream of moves.

```mermaid
flowchart TB
    accTitle: How browsers connect in a larger room
    accDescr: Every browser contacts the room service. One guest connects to the coordinator and another goes through a helper.
    S["Room service"]
    S -.- C["Coordinator"]
    S -.- H["Helper"]
    S -.- B["Guest B"]
    S -.- A["Guest A"]
    C <--> A
    C <--> H
    H <--> B
```

*Dotted lines carry room messages. Solid lines carry game traffic. Any solid line can use TURN.*

The coordinator can open up to 100 game links. Each player connected to it can forward updates to as many as 16 more friends and pass their controls back. That gives the room a hard limit of 1,701 seats, including the coordinator. Actual playing capacity depends on the devices and the network.

Forwarding cuts the number of copies the coordinator sends, at the cost of an extra network hop for those friends. The helper gets no extra say over who wins a pickup.

## The race on step 101

We built a [small experiment](examples/one-crate.mjs) using the game’s movement, message and recovery code. Player 1 coordinates. You are player 2. At step 100, you and player 3 each have 52 health. You stand one cell away from the same crate, on opposite sides.

1. **You press right.** Your browser numbers the move and applies it to a private copy of your character. You see yourself move immediately. This is *client prediction*. The crate still belongs to the shared game.
2. **Your move travels.** A control sample takes eight bytes before network overhead. It carries a number, movement, aim, buttons and the selected item. Your friend presses left. Both messages reach the coordinator in time for step 101.
3. **The coordinator runs the step.** It takes a command from each guest’s short queue, adds its own and sends the changes since the previous step. Everyone runs the same rules in the same player order.
4. **Your browser checks its prediction.** The reply tells it which move the coordinator used. It starts from your confirmed position and reapplies any moves still waiting for a reply. Small differences fade out over 80 milliseconds.

Who wins? The game checks for a pickup after moving each living player. The first one in range takes the crate and removes it. Here is what happened when we changed the order of the messages and then the order of the players.

| Player order | First message | Player 2 health | Player 3 health |
| --- | --- | ---: | ---: |
| 1, 2, 3 | Player 2 | **77** | 52 |
| 1, 2, 3 | Player 3 | **77** | 52 |
| 1, 3, 2 | Player 2 | 52 | **77** |
| 1, 3, 2 | Player 3 | 52 | **77** |

This rule gives the earlier player in the list an advantage in an exact tie. Network delay still matters. A move that misses step 101 might arrive after the crate is gone.

## Now close the laptop

A lost connection can mean the host has left, switched networks or simply put a tab to sleep. Choosing a replacement too soon risks two groups playing different versions of the same match.

The coordinator checks in with the room service about every two seconds. If its last confirmed check is 7.5 seconds old, it stops advancing the game. The service holds its place for up to 8.5 seconds after a temporary disconnect. A clear departure can start the change immediately. A longer outage of the room service can stop play even when the game links still work.

Once the old coordinator loses its role, the service opens a new **term**, a number that lets browsers reject messages from the old coordinator. Registered browsers report how far they got, a short fingerprint of their game state and how well they can run the game. The service prefers a running match over a lobby, then looks for the most recent reliable copy. At the same point, two matching copies can outweigh a faster browser that disagrees.

```mermaid
sequenceDiagram
    accTitle: One guest takes over after the host leaves
    accDescr: The room service collects reports and selects player 2. The two players reconnect and player 3 replays one missing step.
    participant A as Player 2
    participant R as Room service
    participant B as Player 3
    A->>R: Report progress
    B->>R: Report progress
    R-->>A: You coordinate
    R-->>B: Join player 2
    A->>B: Checkpoint at 101
    B->>B: Replay step 101
    B-->>A: Send next move
```

The replacement reconnects the players under the same invite. It sends a **checkpoint** with the player list, step number and a fingerprint of the expected result. It can include up to 12 recent steps, about 400 milliseconds of play.

Suppose player 2 has step 101 and takes over. Player 3 missed it. By replaying the missing moves, player 3 sees the crate disappear and player 2’s health rise to 77. A matching fingerprint lets them continue.

Now suppose the replacement only has step 100. A browser that saw step 101 may have to go back to a recent local save. In our experiment the crate reappeared, the extra health disappeared and both players had 52 health again. Repeating the moves awarded the crate exactly once.

Even a friend who joins for a second can change the result. A new peak in team size immediately adds zombies to the remaining wave. Leaving only reduces the next wave. To recreate the fight, browsers need to know when that friend joined, even if they are gone by the time the game resumes.

**A confirmed pickup can still disappear after a crash.** The game resumes from a surviving browser’s copy. A browser that cannot recreate that copy requests a fresh one. If everyone leaves, the run ends. There is no saved world in Cloudflare.

## Two bugs we found by breaking the game

**Switching tabs could slow down the whole room.** In a two-tab Chromium test, the hidden coordinator ran at 0.97 steps per second. So did the player in front. We let incoming controls wake the coordinator’s usual clock. The clock still checks whether a step is due, so sending more messages cannot speed up the game. Both tabs reached 29.99 steps per second. When we froze the page completely, the other browser took over.

**One player catching up could cost everyone bandwidth.** Every 60 steps, the coordinator sends a checksum, a short number each browser can calculate from its own game. If the numbers disagree, the browser asks for a repair. Like a late arrival, it needs the current world and the previous controls to read the next update. We used to reset the stream for everyone. Now we send that information just to the player who needs it.

In a [test with 1,000 unchanged inputs](../test/repair-benchmark.mjs), the next update after a repair fell from 8,006 bytes to 6 bytes on each of 100 outgoing links. The recovering player still needed a separate 68,852-byte copy. Those are encoded message sizes in a controlled test. In a real fight, players keep moving and changing aim.

## How many players can actually play?

We ran **100 complete game simulations on one Mac** twice. Ten drew the game and played audio. We added an 80 ms round trip per link, varied delivery times and introduced 125 ms stalls. Both runs held 30 steps per second.

Even at that speed, a reply can take several steps to arrive. For the slowest of the ten visible games in the first run, 95% of input confirmations came back within 220 ms. The rest took longer. This is why the browser shows your own movement before the reply arrives.

We closed the coordinator twice in each run. All 98 remaining copies agreed. The mid-wave changes took 703 and 847 milliseconds. Each lost one step, about 33 milliseconds of play. A separate five-player test on the public service forced every connection through TURN. The switch during combat took five seconds.

The bigger tests taught us why counting connections can mislead. In one repeat with 1,100 connections, three full games agreed and all 1,097 other clients received every update. Yet 1,039 of those clients missed at least one target for sending controls or getting replies. Even an 800-connection repeat failed. The machine generating the load also stalled, so we need tests across several devices before we can put a reliable number on a room.

## Can we split the arena?

The current design still needs one browser to order every step. Everyone still simulates the whole battle. It also assumes friends who follow the rules. A matching fingerprint helps spot mistakes and offers little protection against a dishonest coordinator.

An [optional experiment](placement.md) divides the map into 30 areas. A move carries an area number in five unused bits of the eight-byte message. The number refers to a place, so it stays valid when we suggest a different browser to handle that area.

The experiment checks which browsers have spare capacity. For quiet areas, a repeatable calculation ranks candidates for each area and gives stronger browsers a better chance. This is called *weighted rendezvous hashing*. If everyone else’s capacity stays the same, adding a new candidate only changes the areas it wins. For active fights, the game also considers network delay and which players are attacking the same zombies.

The suggested owners check whether they saw the right inputs. The coordinator passes short status reports between candidates. This limited exchange, a form of *gossip*, lets us check the plan while one coordinator still orders every step of the live match.

Two teams defending distant camps might benefit from separate coordinators. Then a player crosses the boundary, a wall spans it, or a crate lands right on it.

That crate is the test for the next design. If both camps reach it together and one coordinator disappears, the survivors still need one answer about who got those 25 points of health.

---

*Based on Block & Horde’s version 5 multiplayer protocol, tested December 13, 2026.* Run `node docs/examples/one-crate.mjs` from the project root with Node 24 to repeat the example offline. It runs three game copies in memory and checks both recovery points.

Follow a move through [prediction](../src/prediction.ts), [the message format](../src/wire.ts) and [the game rules](../src/game.ts). The [election](../worker/handoff.ts) and [recovery](../src/recovery.ts) code handle a host leaving. The [test report](multiplayer.md#recovery-under-faults) and [design notes](peer-world.md) cover measurements and limits.
