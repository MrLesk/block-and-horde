# Multiplayer tests

For version 9, see [independent area results and reproduction steps](regions.md#repeat-the-tests). Those checks include input confirmation, movement, shooting, camera updates, recovery and transfers. The full-copy and connection-only measurements below are earlier baselines.

Tested on December 12–13, 2026. See [the architecture](peer-world.md) for what runs in browsers, how a room changes owners, and where the design has limits.

For a repeatable comparison of two builds, use [the multiplayer benchmark](benchmarks.md). It fixes starting positions and player inputs and checks the cost of the [area preview](placement.md). The earlier single runs below describe different workloads. The standalone load driver now enables the preview by default. Pass `--baseline` to run a standard room.

### What the comparison found

The coordinator takes one command from each player's queue per game step. A brief burst of packets can leave two extra commands waiting. When both ends run at 30 updates per second, the queue can then stay two steps behind even after the connection recovers.

The [input buffer](../src/input-buffer.ts) now checks whether a backlog has lasted half a second. If three consecutive samples hold the same buttons, movement, item and orientation, it replaces the middle sample with the more recent aim. It can remove one extra step of delay at a time. Taps, changes of direction, releases and one-time actions keep their order during this adjustment.

Repeated stalls need different handling. The small queue helps when several commands arrive at once and none arrive on the next step. When a burst overflows the queue, the browser keeps that reserve for two seconds before looking for a sustained backlog again. If the queue runs dry within two seconds of catching up, it saves one extra command for the next two seconds. A second extra command can still be removed. The original upper bound on the queue still applies. [Buffer tests](../test/network.test.mjs) exercise these cases.

The coordinator also skips copies of confirmation changes on links where nobody needs them. In a [five-pair local comparison](benchmarks/routed-direct.html) with 100 players in two camps, the queue and message changes cut the slowest guest's confirmation time at the 95th percentile from 95 to 55 ms. In [three pairs using TURN](benchmarks/routed-turn.html) the middle guest improved from 120 to 91 ms. There was no clear gain for the slowest guest over TURN. Upload stayed within the comparison limits in both tests.

In an earlier crowded test, sending through another browser reduced coordinator upload by about 75% but almost doubled confirmation time for the slowest player under heavy simulated stalls. See the [detailed results](benchmarks.md#what-changed-in-play).

We also tested a departure when many browsers had already seen two steps more than the chosen replacement. [Local saves](peer-world.md#when-the-creator-closes-the-tab) let these browsers replay a few steps and check the result against the replacement's exact state. This reduces traffic during recovery. It does not keep progress that the new coordinator never received.

## Recovery under faults

On December 13, 2026 we tested version 5 on one Mac. The purpose was to find failures that affect ordinary co-op and measure how much extra work a single join or repair creates.

| Local test | What happened |
| --- | --- |
| Two tabs in a normal Chromium window | With the coordinator hidden and the other tab active, the old build ran at 0.97 steps per second. The new build stayed near 30. Both copies agreed after switching tabs. When we froze the entire page, the guest took over. The old coordinator stopped on wake. |
| A room split into two pairs | Only one pair could keep advancing. The isolated coordinator stopped, then rejoined the running game through the original invite. |
| Two lobby votes arrived before the only running copy | The running game survived. An unfinished join also completed on the new coordinator. |
| A slow guest during a change of owner | The ready players resumed after about 1.7 seconds. The delayed guest caught up separately. |
| 98 players joined two active players at once | We also closed the coordinator during the rush. In five runs all remaining players were ready in 1.59 to 2.34 seconds. Their game copies agreed after another 90 steps. No extra full repairs were needed. |
| 100 simulations, ten with graphics and audio | With an 80 ms simulated round trip, 20 ms jitter and 125 ms stalls, the game ran at 30 steps per second. The mid-wave handoffs took 703 and 847 ms across two runs. Each lost one step. In each run all 98 remaining copies agreed after two changes of owner. |
| 1,100 local connections for two minutes | Three browsers ran the full game. The other 1,097 clients sent controls and read updates. In the first run all moved and fired. A paused handoff took 1.33 seconds and all 1,099 survivors continued. See the failed repeat and follow-up checks below. |

The 100-player runs used 24 direct connections and 75 guests behind helpers. The slowest rendered guest's input confirmation time at the 95th percentile was 219.6 ms in the first run and 206.2 ms in the second. The worst frame gaps at the same percentile were 10.9 and 10.1 ms. Predictions kept local movement responsive while the browser waited for confirmation.

Since version 6, the recovery tests watch actual WebSockets during a ten-second pause. Each guest must close its setup socket, receive idle checks over WebRTC and stay in the same game. Only the coordinator keeps a WebSocket open. The tests also cover a stalled helper, an open but silent coordinator, repeated reconnections and a simultaneous loss of the signaling and game links. One test deliberately reopens a connection before the service has noticed the old one closed. Run the same recovery cases against the local Node server and the Cloudflare Worker emulator with the first two commands below.

```sh
npm run test:resilience
npm run test:resilience -- --worker
npm run test:network
npm run bench:repair
npm run test:load -- --players=100 --render=10 --seconds=35 --direct=24 --audio --rtt=80 --jitter=20 --stall=125 --handoff --live-exit --baseline
npm run test:load -- --players=1100 --render=3 --native=5 --group=10 --seconds=120 --transport-only --handoff
```

[The repair benchmark](../test/repair-benchmark.mjs) uses the game's encoder with simulated links and unchanged controls. With 1,000 players, sending one private copy used to reset all 100 outgoing streams. The next update took 8,006 bytes per connection. It now takes 6 bytes. The private copy itself fell from 176,556 to 68,852 bytes including the input values needed to read the next update. These counts exclude network overhead. Changes in aim and movement add bytes.

### What failed under load

One early 1,100-connection test passed. The repeat failed while other tests were running. In that repeat all 1,097 extra clients received all 3,602 steps and the three games agreed, but 1,039 clients missed at least one [control check](../test/native/coverage.mjs). Each sender has to stay within 5% of the game step count, appear in at least 95% of steps and get distinct replies to at least 90% of its samples. These checks stayed the same throughout.

Running one test at a time did not remove the failures. The table shows selected results from [the connection tests](benchmarks/recovery-connections.json). Each test ran on one Mac with three complete simulations and five processes running the extra clients. The first two runs used the optional area preview. The last two used the standard room. None of these four runs passed. Use the traffic counts to diagnose the runs. They cannot establish a speed gain or a supported player count.

| Room and build | Players | Play time | Extra clients below target | Data sent by coordinator on game links |
| --- | ---: | ---: | ---: | ---: |
| Preview before grouping confirmations | 1,100 | 120 s | 1,019 of 1,097 | 741.5 MB |
| Preview after grouping confirmations | 1,100 | 120 s | 979 of 1,097 | 300.1 MB |
| Standard, version 4 | 1,000 | 45 s | 997 of 997 | 212.7 MB |
| Standard, version 5 | 1,000 | 45 s | 912 of 997 | 116.1 MB |

In the second row, all 98 direct load clients passed. All 979 failures were behind helpers. A diagnostic run showed pauses of over a second in a process running about 220 clients. Changing the number of processes, changing a forwarding timer and dropping one of the rendered views did not reliably solve this. Even the 800-connection repeat failed the input checks. The benchmark stops before the planned handoff on a failed load check. A stronger test will need separate physical devices generating traffic, including independent measurements of both hops.

The second part of `npm run bench:repair` measures what happens when many players need a correction to their input confirmation on the same step. It generates 300 steps with 1,100 inputs, 100 outgoing links and a fixed movement pattern. With corrections on 15% of inputs, sending just the local group's corrections cut the total from 46.35 MB to 39.62 MB. At 50% the change was 83.78 MB to 40.32 MB. Without corrections both used 39.31 MB. These are encoded bytes before pairing, outside a live game.

We also isolated the game rules with `npm run bench:scale -- 1000 450`. Two copies simulated the same 1,000 fighters with up to 1,400 zombies. Their checksums agreed across four control patterns. On this Mac the 95th percentile for one simulation step ranged from 0.86 to 2.56 ms. This measures the game logic alone. It leaves out drawing and live connections.

The current tree holds at most 1,701 players. That is a limit on connections. It says nothing about how many full game simulations a crowded fight can sustain. Every participant still simulates the arena, and one browser orders all actions. The [area design](peer-world.md#2-many-areas-no-room-wide-game-loop) remains a proposal for a larger world.

## What these numbers measure

One Mac ran all the clients. The TURN tests used the real public WebSocket service and Cloudflare's relay over the internet. Playwright loaded the game from this checkout with test hooks to drive the controls and inspect state. The published page was also checked separately without hooks. No other people's rooms were used.

The 10-player test renders all ten. The 100-player test runs 100 separate game simulations in Chromium with ten rendering the game and playing audio. The other 90 still send inputs, predict their own player, apply each update and check the final game state.

The 1,100-player test exercises real WebRTC links locally. Three Chromium clients run the entire game. Another 1,097 clients use the same connection and packet code with a native WebRTC driver. They move, shoot and decode every step. They skip rendering and world simulation. This measures the coordinator, the forwarding network and three real game views. It does **not** establish support for 1,100 independent internet devices.

A simulation step is one update to the shared battle. The target is 30 per second. FPS is browser drawing callbacks per second. It does not measure a physical display. The slowest view is reported. The 95th percentile is the frame gap that 95% of frames meet or beat, using the worst rendered browser. Occasional longer stalls are still possible.

Coordinator upload is application data sent during play, in decimal KB/s. It excludes WebRTC overhead, transport retries and other players' forwarding traffic. It is not a Cloudflare bill. Everyone moved and fired in the passing runs. A handoff test stops on a known step, closes the coordinating tab, checks the entire replacement world against the prior one minus the departing player, resumes combat and verifies the survivors agree. Separate tests close a tab during an active wave.

## Current release checks

On December 13 we checked the published version 5 page on both public domains. Two players built, fired, paused and disconnected on the public site over a direct Chromium link and again over forced Cloudflare TURN in WebKit. Both invite and home page previews passed.

We also used a test build of the same code with the public room service in private rooms. The original game links survived while both browsers restored signaling in 943 ms. Losing both kinds of link together still preserved the player's identity. In a five-player room with TURN forced on every game link, replacing the coordinator took 5.06 seconds in the lobby, 5.00 seconds during combat and 5.13 seconds while paused. An invite opened during a later election joined automatically. The tests used browsers on one Mac.

## Earlier comparisons

The [two-minute browser check](benchmarks.md#two-minutes-with-100-game-copies) runs 100 complete simulations on local WebRTC. The [large connection tests](#sustained-local-connections) instead run three complete simulations, with up to 1,097 extra clients sending controls and decoding updates. We tested the published site separately with a Chromium guest on a direct link and a WebKit guest using TURN. Both guests built and fired on phone-sized screens. A six-player preview room using TURN also passed the coordinator exit, original invite, late join and restart checks.

TURN passes game data through a relay when a direct connection fails. The [paired reports](benchmarks.md#what-changed-in-play) compare speed. The earlier [two TURN runs](benchmarks/turn.json) below checked the area preview and two consecutive exits before we changed how the game distributes input confirmations. We forced TURN for every link to exercise that path. The layouts and network conditions differed between these single runs.

| Players | Relay links | Play after warmup | Worst guest input p95 | Local draw p95 | Frame gap p95 | Coordinator upload | Paused exit | Mid-wave exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 in two camps | 9/9 | 18 s | 148 ms | 8.9 ms | 10.0 ms | 3.98 KB/s | 3.62 s | 3.67 s |
| 100 in one crowd | 99/99 | 22 s | 125 ms | 8.6 ms | 10.6 ms | 228.75 KB/s | 6.50 s | 6.36 s |

Each run included four extra seconds of warmup. Everyone moved and fired. The simulations agreed and ran at 30 steps per second. None of the ten rendered views in either run had a frame gap above 50 ms during measurement. Local draw measures the time from submitting a command to finishing the next draw with an active predicted player. Input confirmation includes the wait for the coordinator's reply.

After a paused exit we closed the replacement's tab during play. The 8 and 98 remaining players continued for 100 more steps with matching game states. Neither run lost a step or needed a full repair. The 100-player preview verified 66,000 area inputs, including 11,088 on other browsers. No check missed its deadline or disagreed.

In the six-player test, exactly one guest gained the start-wave control when the creator closed the tab. A new guest joined with the original invite. The replacement's saved map showed six eligible browsers and no assignment to the former coordinator.

### A lost relay connection

The [first paired TURN attempt](benchmarks/turn-interrupted.json) stopped in the second game. A guest had no active link at step 416. The other 99 game copies reached step 660 with matching results. The final connection check confirmed 98 of 99 paths. The benchmark kept the failure and gave the pair no speed score. These observations cannot identify what broke the link.

The [two-player reconnect test](../test/latency.mjs) deliberately withholds the first answer during connection setup. After the same player joins, moves and fires, the test closes the active channel. Both players must reconnect with the same inventory and identical game states. With 240 ms of added round-trip delay, the reconnect took 274 ms locally and 3,715 ms over public TURN. On TURN the test checked the actual selected relay at both ends before and after the break. This smaller test exercises reconnection without reproducing the conditions of 100 concurrent players.

### Sustained local connections

The [connection results](benchmarks/connections.json) include both valid and failed tests. Three browsers ran the full game. The other clients used local WebRTC connections, generated controls and decoded the game stream. They had no simulation and could not qualify to manage areas. The 1,000-participant tests used 100 direct links to the coordinator and 899 guests connected through helpers.

#### With shorter updates

The build with [shorter updates](benchmarks.md#sending-fewer-copies-of-input-confirmations), `9d80a201599968f1`, passed **three consecutive two-minute runs at 1,000 participants**. We used five native worker processes and guests joined ten at a time. Every player moved and fired at least 185 shots. All three rendered views kept up at 30 game steps and 120 drawing callbacks per second, with no gaps over 50 ms.

| Trial | Inputs per extra client | Lowest share with distinct replies | Worst guest p95 | Worst frame gap p95 | Coordinator upload | Paused exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 800 players | 3,601–3,603 | 98.89% | 133 ms | 10.0 ms | 1.53 MB/s | 1.97 s |
| 1,000 players, first | 3,595–3,602 | 98.72% | 148 ms | 10.0 ms | 1.92 MB/s | 2.03 s |
| 1,000 players, second | 3,597–3,604 | 98.67% | 150 ms | 10.0 ms | 1.93 MB/s | 2.07 s |
| 1,000 players, third | 3,595–3,603 | 98.61% | 150 ms | 10.0 ms | 1.92 MB/s | 2.02 s |
| 1,100 players, first | 3,597–3,602 | 98.33% | 165 ms | 10.0 ms | 2.14 MB/s | 2.14 s |
| 1,100 players, second | 3,592–3,603 | 97.81% | 174 ms | 10.0 ms | 2.15 MB/s | 2.12 s |
| 1,100 players, third | 3,598–3,603 | 97.72% | 183 ms | 10.1 ms | 2.17 MB/s | 2.12 s |

After we closed the coordinating tab, all 999 survivors in each 1,000-player test continued for at least 105 more steps. Both full browser copies agreed. Every other connection received the updates. None needed a full repair. The 800-player check also passed with all 799 survivors continuing for another 106 steps.

We also repeated the two-minute test three times at **1,100 participants**. This used 100 coordinator links and 999 forwarded guests. All three runs passed with 30 updates per second and no frame gaps over 50 ms. Every participant moved and fired at least 185 shots. After each exit, the 1,099 survivors continued for at least 105 more steps. Both remaining simulations agreed each time. The three full games and 1,097 other connections ran on one Mac.

These are local connection and recovery tests on one machine. The 100-player browser tests use more full game copies. Neither test establishes how many people can play together across home networks. In particular, about 1.92 MB/s of game data already needs over 15 megabits per second of coordinator upload before network overhead.

#### Before shorter updates

Three consecutive 35-second runs passed with **1,000 participants** using five native worker processes and guests joining ten at a time. These runs used build `2db757010ef06566`.

| Trial | Inputs per extra client | Lowest share with distinct replies | Worst guest p95 | Worst frame gap p95 | Coordinator upload | Paused exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,044–1,054 | 96.38% | 158 ms | 10.1 ms | 2.44 MB/s | 2.02 s |
| 2 | 1,046–1,053 | 96.67% | 155 ms | 10.0 ms | 2.48 MB/s | 1.98 s |
| 3 | 1,048–1,053 | 96.76% | 163 ms | 10.1 ms | 2.43 MB/s | 1.97 s |

All three runs reached 1,052 steps at 30 per second. Every player moved. The fewest shots fired by any player was 98. No rendered view had a gap above 50 ms. All 999 survivors continued for at least 105 more steps after the exit. The two remaining browsers agreed and every extra client received every step. No full repair was needed.

In an earlier run with 1,000 participants that admitted 20 guests at a time, 881 clients missed the load target even though the game still ran at 30 steps per second. Different group sizes change both the timing and which link runs in which process. Groups of ten gave repeatable results for the short test on this Mac.

Longer and larger rooms exposed two limits.

- Both two-minute tests at 1,000 participants failed on this earlier build. All players moved and fired, and the browsers kept up at 30 steps per second. In each trial, 881 of the 997 extra clients got a separate reply for fewer than 90% of their inputs. The lowest share was 81.99% with groups of ten and 49.91% with groups of five. In the latter test, 19 clients also sent too few inputs and 719 had too few steps with active controls. These counts overlap. A healthy frame rate alone can hide this problem.
- At 1,100 participants, two of three 35-second runs passed. The slowest guest's confirmation p95 reached 207 and 324 ms in those two runs. In the third run 979 extra clients fell below the reply target. This size is still unreliable on the test machine.

We repeated the two-minute test at **800 participants** with three full games and 797 extra clients. The coordinator had 100 direct links and 699 clients connected through helpers. All three runs passed with 30 steps per second and no frame gaps above 50 ms. Every player moved and fired at least 172 shots. Each time the coordinator left, the 799 survivors continued for at least 106 more steps.

| Trial | Inputs per extra client | Lowest share with distinct replies | Worst guest p95 | Worst frame gap p95 | Coordinator upload | Paused exit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3,582–3,596 | 97.47% | 155 ms | 10.0 ms | 1.71 MB/s | 1.98 s |
| 2 | 3,577–3,587 | 96.60% | 188 ms | 10.1 ms | 1.78 MB/s | 1.90 s |
| 3 | 3,581–3,594 | 97.21% | 163 ms | 10.0 ms | 1.74 MB/s | 1.86 s |

The local test puts both ends of all connections on one computer. A failure shows a limit of this setup. To isolate the cost of the browsers from the cost of generating the load, repeat the test across several devices before making a public capacity claim.

## Earlier measurements

| Players and path | Play time | Lowest steps/s | Lowest FPS | 95% frame gap | Coordinator upload | Handoff |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 on public TURN | 22 s | 30 | 120 | 9.3 ms | 3.9 KB/s | 3.51 s |
| 100 direct, local | 35 s | 30 | 118.9 | 10.5 ms | 231 KB/s | 1.43 s |
| 100 on public TURN | 65 s | 30 | 97.4 | 18.8 ms | 241 KB/s | 6.23 s |
| 1,100 local, three full worlds | 35 s | 30 | 119.9 | 9.3 ms | 5.31 MB/s | 2.87 s |

The 100-player tests include 99 real connections. Both runs ended with identical game checksums on all 100 simulations and a successful transfer to 99 survivors. Across the ten views there were 12 frame gaps above 50 ms in the direct test and 15 in the TURN test. The tests show good average performance with occasional long frames.

The public test verified TURN on all 99 connections. The median round trip reported by the selected WebRTC connections was 47 ms. The players completed 1,954 simulation steps and each fired at least 231 times. No repair was needed. All 98 returning guests reused their copies after the coordinator left. This cost the replacement 190 KB of game data. Replicating the full 136.5 KB world to 98 guests would have required at least 13.37 MB. An earlier build took 12.89 s for handoff on the same test. Network conditions and game state vary between runs.

The public test then closed the replacement's tab during combat. The 98 survivors chose one new coordinator. The rendered browsers were back in the fight after 6.78 seconds. The replacement picked up at step 2,102, the last update the outgoing browser sent. None of the survivors needed a full repair. After another 100 steps all 98 still agreed. A different run with uneven delays lost one step, so zero lost progress is not guaranteed.

The earlier test with 1,100 participants used 100 coordinator links and 999 forwarded connections. The replacement kept the exact paused game. The remaining 1,099 participants received the next 108 steps. The test only checked that everyone moved and fired at least once. A later trace found that some of the extra clients could receive every step while sending fewer than two controls a second. Treat this row as a connection and handoff check only. It cannot establish the upload or latency for 1,100 continuously active players.

### Single-browser limits

In a separate 12-second rendering test with 1,100 scripted fighters, rapid fire and up to 1,400 visible or offscreen zombies, one browser ran 30 steps per second and 120 drawing callbacks per second. Its 95th percentile frame gap was 9.2 ms on a desktop layout and 9.3 ms with phone-sized controls. Both tests used the same Mac. All fighters shot. This is a deliberately busy local scene with extra supplies and no network traffic.

In four 450-step simulations with 1,100 fighters, 95% of game steps took at most 1.02 ms for normal fire, 2.31 ms for automated targeting, 2.13 ms for rapid fire and 2.79 ms for spread fire. The worst 99th percentile for simulation plus encoding was 3.18 ms. Sustained rapid fire sent 135 KB/s per link. The available upload can become a limit before computing the game does.

### Offline area experiment

The [area benchmark](../test/partition-scale.mjs) models 10,000 fighters across separate, non-interacting fights. Each area runs the real simulation three times. One copy produces ordered packets for the other two. Every fighter moves and fires. Each run covers 240 steps, or eight seconds of game time. Processing is sequential on one computer with no real-time pacing.

| Layout | Actual computation time | Owner step and encoding, 95th percentile | Largest average per update stream | Leaders replaced |
| --- | ---: | ---: | ---: | ---: |
| 100 areas × 100 fighters | 21.9 s | 0.65 ms | 5 KB/s | 99 |
| 10 areas × 1,000 fighters | 5.2 s | 1.59 ms | 39 KB/s | 9 |

At step 80 the benchmark removes every leader except the first one. It switches each affected area to an existing backup and adds a fresh copy 15 steps later. All three worlds in every area matched at the end. In the first layout the unchanged area produced exactly 30,714 bytes both alone and alongside 99 other areas. The second layout produced 295,051 bytes for the same comparison. The first wave accounted for all 380,000 zombies across the game in both layouts, including those still waiting to spawn.

Each area uses the full map and its own limit of 1,400 active zombies. More areas increase the total number of zombies the machine can have active at once. This explains why the first layout costs more in total even though it costs less per owner. The benchmark excludes network traffic, actual voting, rendering and interactions across areas. It cannot demonstrate a live 10,000-player game. Its role is to estimate local processing and update size before attempting connected areas.

### What changed

- Before optimization, the ten-player WebSocket fallback used 302 KB/s at the coordinator. The old 100-player direct run sent 17.5 MB/s, lost a participant and left a guest on step 174 while the coordinator reached step 422. The new payload records changes in input. The large improvement comes from the game protocol as well as the change of transport.
- A build that tried to drive 500 Chromium clients on this single Mac saturated the load generator. The coordinator dropped to about 17 FPS and the simulation fell to 24 steps per second. The separate native driver reduces the work on the test machine. It can still run out of resources.
- With a simulated 240 ms round trip, two runs showed a local shot in 9 and 41 ms. Movement appeared in 15 and 48 ms. Confirmation from the shared world took 298 and 331 ms. Each shot spent one round. The test also drops a connection setup message, breaks an active channel, and checks game state after reconnection.
- With ten rendered clients, 140 ms of simulated round-trip delay, 20 ms of variation and repeated 125 ms delivery stalls, every world matched. The simulation held 30 steps per second. A reliable channel can still delay remote actions during an outage.
- A 74-second run with 100 simulations forced 24 coordinator links and 75 forwarded paths. Each physical link added 80 ms round trip with up to 20 ms of variation per direction and occasional 125 ms stalls. Forwarded players passed through two such links. Every copy matched without repair after 2,224 steps. The slowest of ten views averaged 106 FPS with a worst 95th percentile frame gap of 17.1 ms. The coordinator sent 75.7 KB/s, switched in 1.82 s and all 99 survivors continued.
- A second exit during combat exposed the cost of small timing differences. Before replay, 38 of the 97 guests needed private full repairs. In two runs with replay, 59 and 79 guests were one step behind. All caught up from recent updates without full repairs. The new owner was one step behind the outgoing browser. The 98 remaining participants matched after another 100 steps. The test checks the chosen copy against the outgoing browser's history of actual game updates.
- The [migration test](../test/migration.mjs) forces forwarding even in a small room. It replaces four consecutive coordinators. On the public TURN service, the first three switches took 5.88 s in the lobby, 5.76 s in combat and 5.00 s during a pause. The fourth included a new guest opening the invite while the vote was underway. This guest joined automatically. One variation changes a returning copy's supplies and checks that only this copy gets a full repair. Another cuts a helper's link as the coordinator disappears and checks that the helper's group keeps its inventory.
- A separate [in-memory model](../test/areas.test.mjs) tests the proposed area replicas. It checks losing an owner between a majority write and its confirmation, losing a majority in one area while another runs, and retrying a transfer of barricades across two owner changes. This code only runs in the test suite.

### Limits

The original browser is replaceable while signaling works and a healthy copy can take over. Real handoff time depends on network detection, the number of links that must reconnect and TURN availability. A hard exit can lose unconfirmed inputs. Recovery does not provide permanent storage or protection against a dishonest player. A room with everyone at one barricade has a different cost from many separate groups.

## Repeat the tests

Use Node 24, then install the development dependencies and browser locally. The deployed game itself requires no installation. Run one performance test at a time.

```sh
npm ci
npx playwright install chromium
npm run check
npm test
npm run test:network
npm run test:load -- --players=10 --seconds=18 --rtt=140 --jitter=20 --stall=125 --audio
npm run test:load -- --players=100 --render=10 --seconds=35 --audio --handoff
npm run test:load -- --players=100 --render=10 --seconds=74 --direct=24 --audio --rtt=80 --jitter=20 --stall=125 --handoff
npm run test:load -- --players=100 --render=10 --seconds=35 --direct=24 --audio --rtt=80 --jitter=20 --stall=125 --handoff --live-exit
npm run bench:scale -- 1100 450
npm run bench:arena -- 1100 12 --rapid
npm run bench:arena -- 1100 12 --rapid --mobile
npm run bench:areas -- 100 100 240
npm run bench:areas -- 10 1000 240
```

The optional native driver lives under `test/native`. It only connects to the local signaling service and is outside the site bundle. Use a machine with substantial spare CPU and memory. `--transport-only` skips duplicate simulations on the extra load clients.

The [native load check](../test/native/coverage.mjs) measures each extra client's sent controls, active steps and individual replies. To pass, each client must send within 5% of one command per step, have controls in at least 95% of the steps and get a separate reply for at least 90% of its commands. The last two checks catch long pauses followed by bursts of commands. These are local test thresholds. A failure means we cannot use that run as a performance result for continuously active players. The JSON file keeps the measurements in `botResults` even when the check fails.

The [native worker](../test/native/worker.mjs) binds its connections to this computer and allows packets up to 4,000 bytes on the local interface. During bursts of incoming data, it checks whether input sampling or a short timer is already due. This keeps the forwarding deadlines running when the normal Node timer loop falls behind. Each client still uses its own 30 Hz clock. Browser packet sizes and the public game are unchanged. This test cannot predict how home networks will handle the same number of connections.

```sh
npm --prefix test/native ci --ignore-scripts
mkdir -p tmp
npm run test:load -- --players=800 --render=3 --native=5 --group=10 --seconds=120 --transport-only --handoff --out=tmp/transport-800.json
npm run test:load -- --players=1000 --render=3 --native=5 --group=10 --seconds=120 --transport-only --handoff --out=tmp/transport-1000.json
npm run test:load -- --players=1100 --render=3 --native=5 --group=10 --seconds=120 --transport-only --handoff --out=tmp/transport-1100.json
npm run bench:connections -- tmp/transport-800.json tmp/transport-1000.json tmp/transport-1100.json
```

Give each run a different output filename. To repeat the earlier short tests, set `--seconds=35` and use a new name. The last command compares the recorded load, reply times, upload and takeover. It runs offline and returns exit code 2 if any trial has insufficient input, a failed check or an incomplete handoff. Do not rank invalid runs by timing.

Add `--out=tmp/connection-summary.json` to `bench:connections` to save a smaller report, including failed trials. It leaves out room links, connection details, filenames and individual player data. The failure counts separate input rate, active steps, distinct replies, invalid counts and other problems such as missing updates. One client can miss several targets. The total counts each client once.

The following commands use an actual deployment. Only use a site you operate. These tests use Cloudflare requests and TURN bandwidth. The load driver spaces public joins into groups of at most 38 per 65 seconds. This keeps the test below the site's per-IP setup rate limit. Wait between separate runs. Use `--out=path.json` to save a report. A forced TURN run checks the selected WebRTC connections in addition to the route shown in the game.

```sh
site=https://blockandhorde.com/
npm run test:cloud -- "$site" --touch
npm run test:cloud -- "$site" --touch --relay
npm run test:latency -- --site="$site" --relay
npm run test:placement -- --site="$site" --relay
npm run test:migration -- --site="$site" --relay --drift
npm run test:load -- --site="$site" --players=10 --split --warmup=4 --seconds=18 --audio --relay --handoff --live-exit
npm run test:load -- --site="$site" --players=100 --render=10 --fixed --warmup=4 --seconds=22 --audio --relay --handoff --live-exit
```

The scale benchmark runs the simulation and encoding without rendering. It replenishes supplies to keep each load profile busy. The arena benchmark renders one busy synthetic battle with the usual camera, audio, HUD and effects. The normal multiplayer driver leaves player health, ammunition and damage rules alone.
