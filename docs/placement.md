# Choosing browsers for parts of the arena

For the current game, use [the area guide](regions.md). This page records an earlier placement experiment. It calculated assignments while one player still ordered the fight and each browser ran every step. Only the test harness can select this model.

## Reproduce the experiment

Run `npm run test:placement` for six local pages. The original owner opens the diagnostic map and saves a report. The test closes that tab, checks the replacement’s map and joins a new browser through the original invite. The [benchmark](benchmarks.md) times the same model separately.

## Keep addresses separate from ownership

| Question | Where the answer comes from |
| --- | --- |
| Where does this input belong? | [The area address](../src/area-address.ts) depends on the player's position in a fixed six by five grid. |
| Which browsers could handle the work? | [The observer](../src/placement-observer.ts) checks recent reports received over existing links. |
| What needs to stay together? | [Fight detection](../src/fights.ts) groups players by area, distance and actual shared targets. |
| Who should handle each group? | [The planner](../src/placement.ts) compares candidates. [The directory](../src/areas.ts) assigns the remaining areas. |
| Did the candidate see the right inputs? | [The routing check](../src/area-routing.ts) compares compact receipts against the live stream. |
| Who may change the world? | The existing room coordinator orders steps. Only the current [room election](peer-world.md) can replace it. |

An input names one of 30 areas. Five spare bits fit this into the existing eight-byte packet. A zero address works for older clients. The coordinator uses the confirmed position **before** the step to correct a stale address. Crossing a border changes the address on the next step. A guessed or false address cannot move a player or apply the same command twice.

This takes the separation between stable data ranges and their current owners from [ScyllaDB tablets](https://docs.scylladb.com/manual/stable/architecture/tablets.html) and [tablet-aware routing](https://rust-driver.docs.scylladb.com/stable/load-balancing/tablets.html). We use our own selection rule. [Orleans placement](https://dotnet.github.io/orleans/docs/grains/grain-placement/) and [repartitioning](https://dotnet.github.io/orleans/docs/implementation/load-balancing/) are useful references for keeping work close to the people sharing it.

## How a browser qualifies

The room coordinator measures itself about once a second. Each guest sends a small report about every 2.5 seconds. The room identifies the sender from the connection and forwarding tree. Each browser needs two consecutive healthy reports. A player can keep playing when the browser is ineligible for area work.

- Skip a hidden browser, a disconnected link, and reports older than 7.5 seconds of real time or six seconds of game time.
- Skip a browser when a slow simulation step reaches 16 ms, the send queue reaches 64 KiB, or input confirmation reaches 500 ms. Step time and confirmation use the 95th percentile, the value that covers 95% of recent samples.
- Guests must have confirmed inputs and actual outgoing game data. A small queue alone cannot establish available bandwidth. Measured upload describes recent work. There is no separate speed test.
- Treat a browser with no fresh measurements as a player only. If nobody qualifies, the map can stay unassigned. This affects the preview alone.

## How an area gets an owner

**Quiet areas** use weighted rendezvous hashing. A repeatable calculation gives each qualified browser a score for each area in this room. A browser with more spare capacity gets two chances. The three highest distinct players become the suggested owner and up to two backups. With fixed weights, adding one browser changes only the areas it wins. With one qualified browser, it can cover the entire map.

**Active areas** keep players in the same area together. Nearby groups join within eight tiles and can move twelve tiles apart before separating. A chain of nearby players alone cannot stretch a group past 28 tiles on either axis. Sharing a zombie, working on the same wall, or repeatedly hitting the same part of a horde can join groups across this limit. Contacts last four seconds. A vacated area keeps its eligible owner for up to eight seconds to avoid repeated changes at a border.

For each group, the planner weighs travel time on the current links, simulation time, input delay, outgoing data, queued data, proximity to the fight and work on other fights. Direct link times come from WebRTC. Paths through other players are estimates. Unknown links carry a penalty. A score ranks candidates. It cannot predict how fast a new direct link would be.

A challenger needs an advantage of at least eight points and 15% for three consecutive decisions. With many similar browsers, the best score can switch between people every second. The planner keeps testing the same qualified challenger while it stays within three points of the best and still meets both requirements. If an owner stops qualifying, a healthy backup can take its place immediately. The planner favors backups on different branches when possible. A backup suggestion does not guarantee independent hardware or networks.

## What travels between browsers

The preview reuses the current WebRTC links, including existing forwarding helpers and TURN when needed. Each candidate gets a compact set of area numbers at a two-second boundary. Each checks only those inputs in the stream it already receives. The room checks their count and a short fingerprint of the player, step, confirmed area, movement, action, slot and fire state. Aim between shots can be compressed differently on other browsers, so the fingerprint excludes it. The game checks world state separately.

Active candidates send a receipt every two seconds. Idle ones already report their load, so they skip empty receipts. The room passes a summary to a rotating candidate. A summary can carry one recent observation about a third browser. This limited exchange is called **gossip**. It provides status only. The room term identifies the current coordinator. A version within the term identifies the proposal. Old summaries cannot grant control of an area. Busy links can skip low-priority reports.

A missed check means the expected receipt had not arrived by the next check. Inputs before the first assignment, an unfinished final window, or receipts still in flight at the end can be outside the verified count. A count of zero mismatches alone is insufficient. Check how many inputs another browser actually verified.

## Before giving areas control

We still need independent area simulations, agreed changes of owner, overlap for borders, and a single decision for each shared item, kill or wave transition. Gossip can help locate a peer. It cannot settle two conflicting owners. See [the handoff plan](peer-world.md#2-many-areas-no-room-wide-game-loop) and [ScyllaDB's use of consensus for topology](https://docs.scylladb.com/manual/stable/architecture/raft.html).

The next performance claim needs a real reduction in work or traffic for two distant camps, plus acceptable delays with everyone at one gate. Keep the same benchmark settings and test a coordinator exit during movement. A faster placement calculation by itself does not show a faster game.
