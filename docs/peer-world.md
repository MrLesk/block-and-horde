# A battle that survives its creator

**Can a battle survive its creator?** In version 9, the room can elect another owner, and an area can move to a browser with a recent backup. Recovery needs enough reachable copies and a working room service. See [Independent areas](regions.md) for the current rules and tests.

In version 8, the room owner handles invitations and membership. In larger rooms the owner can delegate the game clock to another player. The [game leader and area coordinators](sharding.md) plan zombie moves and resolve conflicts. Both leadership roles can change during play. The hardest case is still a crowd at a single gate. [The test report](multiplayer.md) separates measurements from design targets.

The first design below describes the shared game clock. The second records the original proposal for independent clocks. [Version 9](regions.md) implements a variation of it. One important difference is that changing ownership can briefly pause the whole match.

## 1. One arena, replaceable coordinator

```mermaid
flowchart TB
  S[Room directory · WebSocket setup and elections]
  A[Player A · orders inputs]
  B[Player B · full copy]
  C[Player C · full copy]
  D[Other browsers · full copies]
  E[Other browsers · full copies]
  S -.->|Stays connected| A
  S -.->|Setup and recovery| B & C & D & E
  A <-->|WebRTC| B & C
  B <-->|WebRTC| D
  C <-->|WebRTC| E
```

The first diagram shows the original connections. For large games, see the [two sets of connections](sharding.md#when-the-roles-separate). The room is a group of player browsers. The coordinator is an ordinary player. During a wave it puts inputs in order 30 times per second. Every full game runs the same rules using the same starting seed, input order and confirmed zombie decisions. The selected WebRTC connection can be direct or carried by Cloudflare TURN. Only the browsers simulate the battle.

- The lobby shares a count. At startup a seed and an ordered player list let everyone build the same opening camp. A mid-wave join receives a [compact copy](../src/snapshot.ts) from the coordinator. It includes the previous input values needed to read the next update. Other players continue receiving only the changes. Repeated requests for a copy from one player wait progressively longer, from one to six seconds. The coordinator starts at most four requested repairs per 16 ms. A busy link queues only a player number and gets a fresh copy once it drains.
- Players see their own movement and shot effects immediately. A numbered input lets the browser replay any moves the coordinator has yet to confirm. Predicted hits cannot award kills, spend supplies or damage another player. Remote players move between confirmed positions.
- The coordinator sends the same game actions to every connection. It can use up to 100 direct connections. Each can forward its updates to up to 16 more browsers. Helpers pass inputs back and have no authority over combat. The [shared limits](../src/session.ts) give the room 1,701 seats including the coordinator. The service counts pending connections. A saturated room replies with “Game full”. A failed setup frees its place in the queue. An established player can reconnect three times in a row before a successful connection resets the count. During fast relay retries the Worker can reuse a recent temporary credential on the same guest socket and term for up to one minute. It keeps credentials out of persistent storage.
- If a helper vanishes, its group can negotiate new paths without changing player IDs. A guest receiving no game updates or idle signals asks the room service to check its path. A responsive coordinator tries a direct check through the helper, then moves the guest to another available link if the problem persists. Hidden helpers forward inputs immediately. A hidden coordinator uses incoming inputs to wake the normal clock when the browser slows its timers. Only the clock decides when a step is due.
- Each browser reads its own input confirmations. All browsers still receive every change in movement, aim, actions and active players. The [encoder](../src/wire.ts) shares one short update across links that need no corrections. Other links can receive the complete version. With at least 256 active inputs, many late confirmations can make that version much larger. The coordinator can then send just the corrections for one player and up to 16 others behind that link. It uses this version only when it saves bytes. The [tests](../test/routed-step.test.mjs) compare paired updates, returning players and recovery across different links.
- Every two seconds the coordinator includes a checksum, a short fingerprint of the shared game state. Each browser compares it with its own copy. A mismatch triggers a private repair of the affected copy. A wave grows as people join. Departures reduce the next wave's budget.

### When the creator closes the tab

1. A guest registers as a potential replacement after receiving the lobby or a complete game copy. The service confirms the seat and closes the guest's WebSocket. The [guest directory](../worker/detached.ts) keeps the player number, connection details and a generation number called a **term**. The Worker stores a hash of the reconnect key so it can check the same browser after hibernation. It stores no game history. The coordinator releases the seat when the guest leaves.
2. Active game packets show that a link is working. In the lobby or during a pause, the coordinator sends a small WebRTC ping every two seconds. Helpers forward it and guests reply to their immediate neighbor. A quiet link gets a separate check before the browser tries to replace it. A guest reopens signaling to repair a link or report a silent coordinator. The same browser presents its private reconnect key in the WebSocket subprotocol. If an open WebSocket breaks unexpectedly, the service holds the seat in memory for up to 8.5 seconds.
3. Only the coordinator sends a small connection check every two seconds. It stops advancing the game after 7.5 seconds without a confirmed check. A reply is timed from when the check was sent, so a delayed reply cannot renew an expired check. A guest can report a silent stream. The service checks its own timestamp and waits at least 8.5 seconds since the last contact before removing an unresponsive coordinator. A single complaint cannot remove a responsive one.
4. Once the previous coordinator leaves or loses its authority, the service gives guests time to detect the loss and reconnect. It starts the vote as soon as all are back. For missing guests it waits up to 11.3 seconds after an explicit departure, or 2.8 seconds if the coordinator already timed out. A new term cancels the previous coordinator's authority. The service can select a replacement as soon as every voter replies, or after 180 ms with a majority and a usable running game. Lobby votes allow time for a browser that already received the game start. After 2.8 seconds of voting the service can choose from the available copies even if a sleeping tab never responded. If there is no usable candidate, the room closes. Pending arrivals cannot vote.
5. [Selection](../worker/handoff.ts) prefers a running game, then the most recent ordered update. Two matching copies can outweigh a single extreme claim beyond the 12-step recovery window. At the same update number, matching fingerprints take priority over a browser's reported preference. The tie breakers include visibility, recent simulation cost, reported CPU capacity, connection type and player number. A browser waiting for a repair cannot win. These checks reduce accidental rollbacks and corruption. They cannot prove an untrusted browser is honest.
6. Each browser closes old channels and ignores older setup messages. The successor keeps the confirmed game and the invite code. It removes departed players, clears stale inputs and negotiates fresh paths. A running game continues and a paused game stays paused. If only one player or at most 5% of the guests are still connecting, the rest normally wait up to another 1.5 seconds. The group stops waiting after 6.5 seconds even if more players are delayed. Late links can still recover their seats.
7. The replacement sends the player list, game step and a checksum. During combat it includes up to 12 recent updates, about 400 ms. A survivor can replay a missing admission or missing steps in a temporary game. A mismatch triggers a private repair. Unfinished joins wait for the shared check and then receive their own copy.

The [recovery history](../src/recovery.ts) holds at most 36 KiB of encoded updates. With at least three players, full guests also keep two recent copies of the world and the input values needed to decode the following updates. After an initial save, guests save every 12 steps, staggered by player number. These copies use local memory only.

A guest up to 12 steps ahead of the replacement can start with one of those copies and replay the replacement's recent updates. This can prevent many players from asking for a full repair at once. There is still a small loss of progress if the elected browser was behind. Departures, pauses and full snapshots reset the step history. The last 128 joins within the 12-step window are recorded in order. Even a player who joins briefly can change the wave size. A roster change also clears older local saves. Replay skips visual and sound effects and keeps the visible world unchanged until the entire recovered state passes its checksum. Missing history, a large gap or a failed check still triggers the full repair. Run `npm run test:rewind` to exercise these paths with 44 guests ahead of the replacement.

A repair shares one ordered connection with game updates. One player's large download can still delay their helper's group. The private input values and queue limit how much traffic it adds. A handoff rebuilds the connections. It requires a working room service and at least one reachable browser with a usable copy. The short reservation for a disconnected browser is in memory. A service restart can lose it.

The WebSocket service still matters for a change of owner. The vote selects one owner. Individual game actions still depend on the browsers. A sudden crash can lose a few recent inputs if the replacement was behind. A compromised coordinator or helper can cheat. The design assumes friends who follow the protocol. An isolated group cannot safely promise it is the only surviving copy.

| What goes wrong today | Effect on play |
| --- | --- |
| One forwarding player leaves | Their group reconnects through new paths. The rest of the room continues. |
| The coordinator leaves | The remaining registered browsers vote. The game pauses briefly while they reconnect. One healthy survivor can continue alone. |
| A friend opens the invite during that vote | They retry automatically within the 32-second connection window. They cannot vote until they have joined and received a copy. |
| Only the signaling link fails | The page attempts to reclaim its seat. A longer outage stops the coordinator to prevent two groups advancing separate copies. An active game shows “Reconnecting…” after 1.5 seconds without a step. |
| A browser stops responding but its signaling socket stays open | A guest reports the silent stream. The room service checks the coordinator before opening a vote. |
| Everyone leaves | The game ends. There is no stored world to restore. |

### When one area gets crowded

The [current planner](sharding.md#how-the-map-grows) can split a busy area into up to 16 ranges. The owners work from a common world. The game leader can fill in any gaps immediately because it also holds that world. This is the key difference from the proposal below.

## 2. Many areas, no room-wide game loop

**Proposed next stage.** Keep one invite, one wave and a visually continuous arena. Internally, divide active space into areas. Assign each area to three different browsers. Only the browsers near a fight need full detail about that fight.

```mermaid
flowchart TB
  W[Wave group · start, budget, clear]
  A[North camp · A leads, B and C copy]
  B[Gate · D leads, E and F copy]
  C[South camp · G leads, H and J copy]
  W -.-> A & B & C
  A <-->|Border changes| B
  B <-->|Border changes| C
  A <--> PA[Players near the north camp]
  B <--> PB[Players near the gate]
  C <--> PC[Players near the south camp]
```

This borrows partitioning, replica placement and repair from [Cassandra's Dynamo architecture](https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html). A last-write-wins rule could spend the same plank twice. Use an ordered log and majority agreement for actions with consequences, following [Raft's election and membership rules](https://raft.github.io/raft.pdf). The three copies of one area form one small decision group, independent of other areas.

### Placement and capacity

1. Divide the map along tile boundaries. Keep nearby players together. Split a busy area only if this cuts the work that must cross its borders. Merge quiet neighbors after a cooling-off interval. Start with one area for small groups.
2. Maintain a short, versioned list of willing nearby browsers and backup candidates. Rank each candidate with a stable hash of the match, area and peer IDs. Apply measured limits on upload capacity, simulation time and connection quality. Choose three distinct browsers, preferably on different networks. A phone can play without taking on extra work.
3. Keep all three copies connected to each other. These three links allow the surviving pair to hold an election even during a signaling outage. Each forwarding group keeps a connection to a second copy for failover when capacity allows. Ordinary players never need connections to everyone in the area.
4. Keep the chosen set in the area's agreed membership record. Never let each browser independently decide to replace a slow replica. Copy a checkpoint and its later input log to a new browser before changing membership. Require a majority in both the old and new sets during the change.
5. When a leader leaves, the two surviving copies elect an up-to-date replacement. Old terms cannot write. With fewer than two of the original three, freeze irreversible actions in that area. Keep unaffected areas running. Do not fork the same camp into conflicting versions. With only one or two players in the whole game, use the current small-room policy.
6. Maintain active copies in memory. Persist each voter's term, vote and accepted log entries before acknowledging durable writes. A browser that lost its storage rejoins with a fresh identity. Replacing a lost replica requires an existing majority or a new match. Never treat a tab returning from sleep as the leader by default.

### Which browser decides each action?

| Action | Decision owner | Rule |
| --- | --- | --- |
| Move a fighter | Current area | Predict locally. The ordered input log settles collision and position. Nearby areas receive read-only border copies. |
| Cross a border | Source and destination | Transfer a single ownership record with an increasing generation and an agreed step. The source stops accepting moves before the destination starts. Retry the same transfer ID until confirmed. |
| Place or salvage a wall | Area containing its anchor | Reserve all occupied cells and one supply token. Apply the same operation ID once. A wall spanning two areas requires a reservation in both. |
| Spend shared wood | Area with a reserved share | Pre-assign small shares of the team supply. Refill from the wave group. The sum of unused shares and the reserve must equal the available wood. |
| Hit a zombie across a border | Zombie's owning area | Send the shot ID and trace to intersected areas. Resolve hits in distance order with the same tie break. Each target applies a hit once. Only its owner records a death. |
| Award a kill or spawn a zombie | Owning area | Use a unique spawn ticket and a unique death record. Duplicate delivery cannot create another zombie or reward. |
| Start or clear a wave | Separate three-browser wave group | Agree on the wave number, area membership revision and spawn quotas. Increase the quota immediately on join. Keep the peak count until the next wave. |

Every irreversible event carries the match ID, area, membership version, term, step and operation ID. A committed transfer stays in the source log until its destination acknowledges it. Retries reuse the operation ID. Store deduplication records through the latest possible retry and checkpoint. An ambiguous transfer waits for agreement. A timer alone cannot authorize both sides to spend the same resource.

A wave is complete only after every active area at the same revision has exhausted its quota, has no live enemies and has drained its pending transfers. A join invalidates a pending clear. This slow control path runs at wave boundaries and on membership changes. It never waits on the whole room for every movement step.

### What a player sees while copies agree

The local browser can draw movement and the first shot effect immediately. The area leader assigns each input an order and streams the next steps to both backups. A decision becomes final when the leader and one backup have recorded it in the current term. Each backup only confirms a continuous history. A new leader must have a sufficiently recent log and confirm an entry in its own term before settling previous work. An old leader alone cannot finish a contested action.

Several steps can be in flight at once. At 30 updates per second and an 80 ms round trip, around three steps can be waiting for confirmation. Stopping for the network after each step would limit the group to about 12.5 updates per second. Keep a short history of predicted moves, replay them against the last confirmed state and smooth small corrections. When the history fills, stop advancing speculative play. Continue drawing the last safe state and show a reconnect message.

The HUD shows committed supplies and kills. A wall under consideration can appear as a placement preview. It becomes solid after the reservation succeeds. A player near a border may see a waiting marker during a transfer. Other players in either area keep moving unless their own action depends on that transfer.

### How to keep traffic bounded

- Send inputs to one nearby owner. Replicate ordered inputs to the two backup browsers. Deliver confirmed changes only to subscribers within sight or interaction range. Send distant players grouped counts. Avoid distributing a complete player list every frame.
- Keep a read-only border wide enough for movement while updates are in flight. Query neighboring cells explicitly for long-range shots. Keep navigation across borders consistent by exchanging obstacle revisions and path costs. A stale copy can draw an effect but cannot grant a kill.
- Keep ordinary movement updates disposable when a more recent complete sample supersedes them. Carry commits, construction, inventory and ownership changes on a separate reliable path. Today's compressed input deltas require reliable, ordered delivery until this separation exists.
- Divide the signaling directory as well. A small room-code directory hands out area contacts. Independent signaling objects handle joins in different areas. A [Cloudflare Durable Object has a finite socket limit](https://developers.cloudflare.com/durable-objects/api/state/) and traffic can exhaust CPU first. Game state remains in browsers.
- For a room with many regions, distribute wave budgets through a tree of groups. Aggregate counts upward and allocate unique ticket ranges downward. No top-level browser should exchange commands with every participant.

### Where scaling stops

If twice as many players bring twice as much capacity and spread across twice as many independent fights, work per area can stay roughly constant. If everyone stands at one gate, each player can affect almost everyone else. Sending every changed action to every browser grows roughly with the square of the group size. Forwarding spreads upload cost across browsers but cannot remove the amount each browser must receive and simulate.

The field considered here was 84 by 60 tiles. The current arena is 168 by 120 tiles. A long shot covers roughly 32 tiles. Splitting this particular map into dozens of tiny areas would make most shots cross borders. Keep the simple arcade field until measurements justify a split. For a concentrated crowd, first reduce cosmetic detail and split computation by groups of entities. Exact shared outcomes still need a common ordering for conflicting events. If the area cannot keep up, offer the next group a wait or a separate battle before admitting them.

### Build in small, testable steps

1. **Current release** — test prediction, late joins, forwarding, targeted repair, coordinator loss, repeated elections and TURN. Measure frame times and input response separately.
2. **Area preview** — keep the real game in charge while candidate browsers check area inputs. Measure traffic and time spent on each step. Next, run a three-browser replica group alongside the game. Compare every committed step with the existing simulation. Kill each participant in turn. No double kills, duplicate supplies or rollback of committed events is acceptable.
3. **Two adjacent areas** — replay the same inputs through one area and two areas. Compare the entire world after movement, walls, shots, revives, simultaneous joins and wave completion. Cut connections before and after each transfer acknowledgement. Verify the minority stops making decisions.
4. **Scale test** — compare spread-out camps with an entire crowd at one gate. Run separate physical devices on different networks, including phones and forced TURN. Record slow frames, input delay, game-step backlog, lost progress, upload per device and recovery time. Increase the player target only after both layouts meet the agreed budget.

The [area model](../test/areas.test.mjs) exercises the proposed rule before connecting it to real browsers. It runs the game on three in-memory copies. In the first scenario, a wall reaches two copies and the owner disappears before telling the second one to apply it. A stale copy tries to lead. The replacement recovers the wall, survives a replay from the old owner, and matches an uninterrupted game for 270 combat steps. Another test cuts two peers off from one camp while the other camp advances 90 steps.

The third test moves four planks between camps. The sending leader disappears after reserving them. The receiving leader disappears after delivery and its confirmation never arrives. Both groups retry with the same operation ID. One camp ends with eight planks, the other with sixteen. They started with twelve each. These are fixed groups with controlled message delivery. They do not model persistent storage, browser scheduling, map borders or all possible network failures.

The [offline area experiment](multiplayer.md#offline-area-experiment) ran both 100 groups of 100 fighters and 10 groups of 1,000. It verified that unrelated fights leave one area's result and update size unchanged. The smaller groups reduced the work per owner while increasing the total work across the whole system.

The decisive experiment is whether adding a distant fight leaves the first group's frame time and traffic nearly unchanged with real browsers, network failures and border crossings. A high count of connected sockets alone cannot prove that.
