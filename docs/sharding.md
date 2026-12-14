# Room owner, game leader and area coordinators

This is the version 8 benchmark reference. See [version 9](regions.md) for the architecture in the game. Production links always use the current game rules.

In version 8 the player who opens the room can hand the battle to another browser and keep playing. The room owner holds the WebSocket, accepts new players, tracks departures and handles recovery. In a delegated match that browser has **one gameplay link**. Its own controls go up and its copy of the game comes down. It never forwards gameplay or plans an area.

```mermaid
flowchart TB
  R[Room service] -. WebSocket .-> H[Room owner]
  H -. Setup, membership and recovery .-> A[Game leader]
  H -. Setup .-> P[Other players]
  H <-->|One player's controls and updates| A
  A <-->|Area decisions and steps| B[Area coordinator]
  A <-->|Area decisions and steps| C[Area coordinator]
  B <-->|Forwarding| P
```

Dotted lines show room management. Solid lines show play. A helper forwards traffic. An area coordinator plans zombie moves. A browser can do both jobs. The game leader orders the steps and handles shared effects.

## How to measure it

Run `npm run test:authority` for the leadership handoff and `npm run test:shards` for the zombie planner. Both start local test builds. Use `npm run bench:models -- --players=100 --links=15 --cohost=2 --warm=420` to compare with the current game using the same scripted inputs.

## When the roles separate

1. **Start together.** The owner runs the game while other browsers prove their capacity. At eight or more players, a healthy, visible browser directly connected to the room owner can take over. A full client must support running the clock. Load generators that can only follow steps cannot take this job.
2. **Connect while playing.** The owner introduces the new leader to the other players over existing WebRTC connections. The browsers build a second tree of WebRTC links for gameplay. Each browser needs a new path. Helpers keep the number of direct links bounded. Guests keep their WebSockets closed.
3. **Switch on one step.** After the new paths are ready, the owner finishes pending updates and sends the step number and a fingerprint of the shared world. Every participant must confirm the same checkpoint before the leader starts. A room term identifies the current room owner. A separate numbered handoff identifies the game leader. Old setup messages are discarded.
4. **Keep the same invite.** The room owner accepts new players. The game leader sends their current game copy, adds them to the wave and handles departures. Pause, resume and skip still belong to the room owner. Health checks continue while the game is paused.
5. **Recover.** Below six players, the owner takes back the clock. The gap between six and eight prevents rapid switching. If the leader leaves, stops delivering updates or loses a required route, the room can recover from the owner's last confirmed copy. A player losing both connections gets the usual reconnection grace period before the seat expires. If the room owner leaves, the original election takes priority. A new owner can delegate again after fresh measurements.

The second tree costs setup bandwidth and additional browser connections. If a new route cannot connect directly, the room can use its original paths, including any existing TURN relay, and the room owner keeps or resumes game leadership. The second tree requests no new TURN credentials. The file-only mode skips delegation.

## How the map grows

The map has 30 permanent addresses, each 14 by 12 tiles. Commands still use five bits for the address. Inside it, a stable tile index lets the game divide work into 2, 4, 8 or 16 ranges. The split alternates west/east and north/south. With sufficient healthy browsers, the arena can have up to 480 ranges.

| Players | Target area coordinators from player count | Typical parts per populated area |
| ---: | ---: | ---: |
| 10 | 2 | 2 |
| 32 | 4 | 4 |
| 64 | 8 | 8 |
| 100 | 13 | 8 |
| 128 | 16 | 16 |
| 1,000 | 100 | 16 |

These are planner targets. They do not establish that a device can handle that many players. The planner requests one coordinator per eight players, with a minimum target of two. It can ask for more as the horde grows, up to 100. Only qualified neighbors can receive work. A room with one eligible guest can use that guest. With none, the game leader handles all decisions.

An empty area can stay whole. A dense camp or a horde can split a range earlier. Each part of a divided area gets a different qualified owner. Fewer eligible browsers reduce the number of parts. Busy areas have a four-second cooling period before they merge. The game uses weighted rendezvous hashing, a stable way of ranking candidates for a range. It also considers distance to players, shared targets and other assigned work. A map change takes effect on a common two-second boundary.

## What travels

- **Membership gossip.** The game leader compares consecutive confirmed player positions using the same ownership map. A change of owner sends an exit to the old owner and an entry to the new one. Joins and departures touch one side. Moving inside one owner's territory, standing still and changing assignments generate no gossip. New owners can read the starting roster locally. There are no periodic gossip receipts or random recipients in live rooms.
- **Message size.** A packet has a nine-byte header with type, map version and step. Each entry takes six bytes for a player number and a cell number with an exit flag. Events for the same recipient and step share a header. An isolated crossing costs at most 30 application bytes across the two recipients. Only active owners receive changes. The counts are advisory and cannot move players or grant resources.
- **Capacity and assignment.** Direct candidates send small performance samples roughly every 2.5 seconds. The leader requires two healthy samples, recent measurements, at most 90 ms round trip, a visible tab, timely inputs, a low upload queue and enough time to run the simulation. It smooths scores and favors current owners when scores are close. Only changed maps cause assignment messages, with packed masks for each recipient. These messages are separate from membership gossip.
- **Game decisions.** Every four steps the owners plan the moves due four to seven steps later. They send four bits per decision plus a 17-byte header per batch. The receiving connection, term, assignment version, step and task fingerprint must agree. The leader checks occupancy, walls and player contact, then settles competing moves in a stable order. It recalculates missing or illegal moves locally. Three missed batches suspend the owner for at least five seconds. Accepted moves travel with the ordered steps for replay and recovery.

The design borrows stable ranges and split/merge operations from [ScyllaDB tablets](https://docs.scylladb.com/manual/stable/architecture/tablets.html). It borrows resource scoring, smoothing and keeping related work close from [Orleans placement](https://learn.microsoft.com/en-us/dotnet/orleans/grains/grain-placement). The thresholds are local game policies.

## Limits

This is **sharding of zombie decisions**. Every browser keeps the whole game and receives every confirmed step. One game leader still orders inputs and settles combat, shared loot, construction and waves. The upload for those steps moves to that browser. It remains a scaling limit. The [longer-term design](peer-world.md#2-many-areas-no-room-wide-game-loop) explores separate area simulations.

Planning ahead by 133–233 ms can lead a zombie toward an earlier player position. A dishonest owner can suggest a poor legal move. Browser recovery can lose recent actions. Replays require the accepted moves as well as player commands. The game uses TypeScript compiled to JavaScript.

## Version 8 local checks

One local Chromium test ran 100 full game copies on one machine. Ten rendered the game and 90 ran in groups in extra tabs. In a four-second sample after handoff the room owner's outgoing application traffic was 0.25 KB/s, including its own controls. The game leader sent 67.58 KB/s. The original tree carried zero binary gameplay bytes. The room owner had sent about 149 KB of control messages to set up the second tree. The game held 30 steps per second.

That run used 13 area coordinators and reached 205 ranges. By the inspection point the leader had applied 6,465 decisions and sent 16,428 bytes of membership updates for 694 crossings. All copies agreed at 100 players, after player 101 joined and after that player left. After the game leader left the 99 remaining copies agreed again. Separate 10-player tests covered loss of the room owner and shrinking to five players. These are local trials, with no public room or paid relay.

A repeat with a simulated 40 ms round trip and 6 ms of variation per link held 30 steps per second. Room owner upload measured 0.25 KB/s and game leader upload measured 69 KB/s. Thirteen area coordinators contributed moves. All copies agreed after the late arrival, departure and leader change. Neither test measures the total cost of all links or proves real internet performance.

The map below comes from another run with the same simulated delay. The room owner uploaded 0.25 KB/s and the leader uploaded 65.07 KB/s over about four seconds. The game used 205 sections when we sampled the traffic. By the time we paused, the map had merged some sections and showed 198. The 13 area coordinators had contributed 5,808 moves. The 702 crossings had cost 16,776 bytes of membership updates in total, before transport overhead.

![The 100-player match at pause with 198 sections assigned to 13 area coordinators](sharding-100.png)

## Version 7 comparison before the roles separated

These are individual trials on one Mac with 100 game copies, including ten rendered games. The players defended separate camps. Each run reached 1,400 zombies. We used the same starting state and scripted inputs, warmed up for five seconds and measured the next 14 seconds. All 100 copies agreed at the end of each run, with no repairs.

| Direct links from the hub | Mode | Steps/s | Host upload | Host step, p95 | Input confirmation, p95 | CPU per step across Chromium |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 12 | Original | 30 | 28.6 KB/s | 0.6 ms | 52.9 ms | 215 ms |
| 12 | Sharded | 30 | 38.9 KB/s | 0.6 ms | 61.0 ms | 193 ms |
| 99 | Original | 30 | 223.6 KB/s | 0.6 ms | 46.5 ms | 196 ms |
| 99 | Sharded | 30 | 312.9 KB/s | 0.7 ms | 42.9 ms | 188 ms |

With 12 links, the host accepted 22,224 decisions from other browsers. It sent an extra 10.3 KB/s. With 99 links, each update went directly to every guest and the extra upload reached 89.3 KB/s. Each trial held the target rate. These short tests show the work moved. They do not establish a speed gain or a maximum room size.

The 95th percentile (p95) is the time that 95% of samples met or beat. Input confirmation is the median of those times for the nine rendered guests. The host step measures the game loop only. CPU time adds work across all Chromium processes and cores. It can exceed the wall time for one step. CPU and decision totals include the warm-up. Host upload counts application data.

A repeat of the 12-link sharded run reached 30 steps per second, 38.4 KB/s host upload and 56.2 ms input confirmation. It used 213 ms of total CPU per step, close to the original simulation. The number of decisions per browser can change because different room codes and measured link times lead to different assignments.

We also tested two 12-link rooms with an added 40 ms round trip and 6 ms of variation per link. In the first room, the hub used 21,102 remote decisions and covered 1,775 tasks that missed their deadline. In the second, it used 18,187 and covered 42 missed tasks. Both rooms held 30 steps per second before we closed the hub.

| Trial | First hub exit, 99 survivors | Mid-wave exit, 98 survivors | Lost steps at mid-wave exit |
| --- | ---: | ---: | ---: |
| First | 6.1 s | 7.5 s | 0 |
| Second | 6.4 s | 6.3 s | 1 (33 ms) |

All remaining copies agreed after each exit. Recovery still interrupts play when the hub itself leaves. These trials check recovery on one machine with simulated delay. They do not measure TURN performance over the internet.

## Reproduce the checks

```sh
npm run test:shards
npm run test:authority
npm run test:authority -- --players=100
npm run test:authority -- --players=100 --rtt=40 --screenshot
npm run test:authority -- --shrink
npm run test:authority -- --owner-exit
npm run test:authority -- --fail-link
npm run test:load -- --players=100 --render=10 --seconds=14 --warmup=5 --split --direct=12 --baseline
npm run test:load -- --players=100 --render=10 --seconds=14 --warmup=5 --split --direct=12 --shards
npm run test:load -- --players=100 --render=10 --seconds=14 --warmup=4 --split --direct=12 --shards --rtt=40 --jitter=6 --handoff --live-exit
```

The authority tests cover the automatic role switch in real browser rooms. The load driver keeps one room owner as the game leader to isolate the cost of the area planner. The browser fault test stalls a coordinator while its player continues, adds a player, checks the map, closes the hub and waits for the replacement to apply new work. It then makes all guests ineligible and checks that every copy stays in sync. The load driver uses ten rendered games and 90 complete game copies grouped in extra tabs. Omit `--direct=12` to test 99 direct links. Pass `--shards` explicitly to this driver because its historical default measures only the placement preview. The last command adds artificial delay to each WebRTC link. No public room or paid relay is needed.
