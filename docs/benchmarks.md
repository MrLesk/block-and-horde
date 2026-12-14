# Benchmarking multiplayer changes

For the current regional game, see [the version 10 results](regions.md#version-10-on-one-computer) and [how to repeat the tests](regions.md#repeat-the-tests). Use `npm run test:first` for a small room, `npm run test:regions -- --auto --players=32 --instant --combat --rtt=40 --gate` for a split game and `npm run bench:regions` for repeatable comparisons with simulated connections.

For a local comparison with earlier builds, run `npm run bench:models -- --players=10` or `npm run bench:models -- --players=100 --links=15 --cohost=2 --warm=420`. The [paired results](regions.md#comparing-the-previous-game-with-the-current-one) separate the room owner's upload, the other players' downloads and total traffic.

To keep slow attempts, append `--attempts=runs.jsonl` to a `test:regions` command. The driver writes one line after each timed sample, including the settings and every performance limit it missed. If a limit fails under `--gate`, the test stops before the recovery checks. A setup failure produces no timing sample. Save a complete successful scenario separately with `--out=report.json`. See [the stress samples](benchmarks/regions-attempts.jsonl).

## Historical benchmarks

The earlier `bench:multiplayer` benchmark runs the same starting battle twice. You can compare the [area preview](placement.md) with the original simulation, or compare the same mode across two builds. Every player moves, fires and runs a complete game. Each run checks that all copies agree.

| What do you want to check? | Where to start |
| --- | --- |
| What does handing off the game clock cost? | [Measure both browsers](sharding.md#version-8-local-checks) with `npm run test:authority -- --players=100`. The two trees need separate links. |
| Does distributing zombie movement help? | [Compare active sharding with local decisions](sharding.md#reproduce-the-checks). Check accepted moves, missed deadlines and added upload. |
| Did a rule change improve wave pacing or make one weapon dominate? | [Replay the same solo and co-op strategies](balance.md) and compare wave clears, hits, revives and timeouts. |
| Did a change make controls wait longer? | [Replay four recorded schedules offline](#quick-check-for-input-changes) in about two seconds. |
| Does the game feel faster on real connections? | [Compare two builds](#run-a-comparison) with local WebRTC. Check local drawing and input confirmation separately. |
| Can we catch a single slow guest or a bad recovery? | [Check limits on every trial](#set-a-limit-for-every-trial), even when the average looks good. |
| Can the room stay connected with hundreds of players? | [Check sustained connections](multiplayer.md#sustained-local-connections). These tests use three full games and extra clients that only send controls and read updates. |

Use the local tests for everyday changes. Only an explicit `--site` sends the benchmark to a public service. The [TURN tests](multiplayer.md#current-release-checks) send traffic through a real internet relay.

## Quick check for input changes

From the project root on Node 24, replay four 100-player games in about two seconds on the test Mac. This command works offline.

```sh
npm run bench:queue -- --against=docs/benchmarks/replay-before.json --gate
```

For your next change, use `--out=tmp/queue-before.json` before editing the game and `--against=tmp/queue-before.json` afterward. The output shows each earlier value followed by the new value. The comparison rejects a different workload, starting game state or set of delivery times.

For a quick check against the version with shorter updates, run `npm run bench:queue -- --against=docs/benchmarks/replay-routed.json --gate`. This replay gives the same numbers on every run. A single schedule can fail the check. It flags an extra step at the 95th percentile, an increase in mean queue time above the larger of 5 ms and 8%, a rise in combined commands above the larger of 1 percentage point and 15%, or extra coordinator upload above the larger of 0.25 KB/s and 5%. The command lists any failures and returns exit code 2 with `--gate`. A faster result in another schedule cannot hide a failure.

The [timing file](../test/fixtures/queue.json.gz) contains four sets of synthetic browser inputs from one machine. We recorded which game step received each command and which step of the control script produced it. The file holds a starting sample number per guest and pairs of intervals in game steps. Zero means the same step as the previous command. There are no room links, addresses or real player controls. To inspect the JSON, run `gzip -dc test/fixtures/queue.json.gz`.

The [replay](../test/queue-replay.mjs) regenerates movement and firing, runs the game and applies the encoded updates to a second copy. Both copies must agree. With the queue used for recording, all four final game checksums also matched the original browser games. Two different queues can give different results because a command can land on a different game step.

The input count includes a four-second warmup. The figures below cover the next 18 seconds. **Mean queue time** counts the extra game steps a command waits after reaching the coordinator. It excludes network time, drawing and commands without a separate confirmation. Check the combined share alongside it. **Host step KB/s** counts the step packets sent on the coordinator's own links. The forwarding test has 24 such links and the other tests have 99. None of these replays opens a network connection.

| Same arrival times | Original queue | First adjustment | With a spare input | Combined inputs with a spare |
| --- | ---: | ---: | ---: | ---: |
| Local direct | 45.22 ms | 5.29 ms | 5.38 ms | 0.05% |
| 40 ms round trip with up to 12 ms of variation each way | 40.77 ms | 11.30 ms | 15.01 ms | 0.46% |
| Forwarding with repeated stalls | 37.46 ms | 37.46 ms | 37.46 ms | 5.18% |
| Cloudflare TURN | 40.78 ms | 7.93 ms | 10.34 ms | 0.45% |

These are averages for queue time alone. The real TURN timing came from a separate 100-player game. In that replay, the most combined commands for any one guest fell from 15 to 8 after the second adjustment. Coordinator step upload fell from 224.51 to 220.78 KB/s. That change cost about 2.4 ms of extra queue time on average. The [original](benchmarks/replay-before.json), [first adjustment](benchmarks/replay-fast.json) and [second adjustment](benchmarks/replay-guard.json) results preserve the exact counts. Use [the full browser comparison](#run-a-comparison) before judging a change in player experience.

### Sending fewer copies of input confirmations

The [next version](benchmarks/replay-routed.json) sends a shorter update to each connection where nobody needs a correction to an existing confirmation. We replayed all 260,366 commands with the same queue. All four final game checksums, waits, combined counts and confirmation counts stayed identical. Compare these versions offline with `npm run bench:queue -- --against=docs/benchmarks/replay-guard.json --gate`.

| Coordinator step data | Same packet on all links | Shorter updates where possible | Reduction |
| --- | ---: | ---: | ---: |
| Local direct | 219.76 KB/s | 218.95 KB/s | 0.4% |
| 40 ms with variation | 218.80 KB/s | 211.64 KB/s | 3.3% |
| Forwarding with repeated stalls | 68.00 KB/s | 62.72 KB/s | 7.8% |
| Cloudflare TURN | 220.78 KB/s | 215.64 KB/s | 2.3% |

These are game update bytes alone. The replay counts the packet selected for each link. The saved `bytesPerLink` is the average across the coordinator's links. The forwarding trace records arrival times and the number of links. For the replay we assign the 75 forwarded guests in turn to the 24 direct peers. The original game could have used a different order.

## What changed in play

The [input queue](../src/input-buffer.ts) and [shorter game updates](../src/wire.ts) work in ordinary games. The [area preview](placement.md) is a separate experiment. It still runs the entire battle in each browser. These tests use one Apple M5, with a full game per player and drawing and audio on ten of them. Use the HTML reports offline to inspect each pair.

### Balance and gold crates

The [browser comparison](benchmarks/balance-rooms.html) alternated the earlier game and the [updated rules](balance.md) for three pairs each at 10 and 100 players. Each room used two groups, four seconds of warmup and 18 seconds of measured play, then a paused coordinator change. Every player moved and fired. The test used local browser connections. It did not use an internet relay.

The table gives the median of the three runs for each build. For each guest, 95% of separately confirmed inputs came back within their p95 time. The typical guest is the middle guest after sorting by that time. The slowest guest is the one with the highest time.

| Players | Typical guest p95 | Slowest guest p95 | Local draw p95 | Coordinator change |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 38.5 → 39.4 ms | 40.5 → 42.3 ms | 8.7 → 8.6 ms | 1,093 → 1,098 ms |
| 100 | 84.0 → 70.4 ms | 107.0 → 84.7 ms | 18.2 → 13.7 ms | 1,565 → 1,610 ms |

The [individual trials](benchmarks/balance-rooms.json) show variation. The updated 100-player games had slowest-guest times of 67.3, 84.7 and 128.8 ms. The last game had 30 frame gaps above 50 ms across the rendered pages. Median browser CPU time across the room rose from 186.54 to 198.69 ms per game step, with mixed results across pairs. All six updated games sustained 30 steps per second and all survivors continued after the coordinator left. The comparison found no repeated regression. The earlier and updated rules produce different battles, so the comparison measures the combined effect of all the changes.

### Results with shorter updates

We compared the original queue and shared packets against the adjusted queue and shorter updates. Both builds had the same recovery code and the area preview was off. The tables show the median across runs. For each guest, 95% of separately confirmed inputs came back within their p95 time. The slowest guest has the highest p95 in a game.

The [local comparison](benchmarks/routed-direct.html) ran five pairs of 100-player games. Both the slowest guest and the middle guest improved in every pair. The slowest guest's confirmation p95 fell 42% and the middle guest's fell 41%. Data transfer and frame timing barely changed.

| Median across five local runs per build | Reference | Shorter updates and adjusted queue |
| --- | ---: | ---: |
| Slowest guest's confirmation p95 | 95.4 ms | 54.9 ms |
| Middle guest's confirmation p95 | 76.1 ms | 44.9 ms |
| Predicted local draw p95 | 9.9 ms | 10.2 ms |
| Frame gap p95 | 11.2 ms | 11.2 ms |
| Browser CPU per step | 177.90 ms | 181.89 ms |
| Combined commands | 0% | 0.16% |
| Coordinator upload | 217.28 KB/s | 217.32 KB/s |
| Whole room upload | 271.21 KB/s | 270.33 KB/s |
| Paused handoff | 1,489 ms | 1,462 ms |

The [ten individual games](benchmarks/routed-direct.json) ran at 30 updates per second with matching game states and no frame gaps over 50 ms. Every guest sent 539–541 inputs. In the new build, the lowest share with a separate confirmation was 98.70% and at most one command per guest was still in flight when the trial ended. All ten games recovered after closing the original coordinator.

The [100-player relay comparison](benchmarks/routed-turn.html) ran three pairs through Cloudflare TURN. All 594 connections used a relay. End-of-game network round trips were 35 and 36 ms, 34 and 36 ms, then 33 and 34 ms in the three pairs.

| Median across three TURN runs per build | Reference | Shorter updates and adjusted queue |
| --- | ---: | ---: |
| Slowest guest's confirmation p95 | 141.2 ms | 135.7 ms |
| Middle guest's confirmation p95 | 119.9 ms | 91.3 ms |
| Predicted local draw p95 | 10.1 ms | 9.6 ms |
| Frame gap p95 | 11.4 ms | 11.2 ms |
| Browser CPU per step | 199.53 ms | 197.09 ms |
| Combined commands | 0.19% | 0.50% |
| Coordinator upload | 217.87 KB/s | 215.39 KB/s |
| Whole room upload | 268.93 KB/s | 266.86 KB/s |

The middle guest's input confirmation time fell 24%. This improvement appeared in every pair. The slowest guest improved by 5.5 ms in the medians, below our threshold for a clear gain. Both upload figures stayed within budget. The [six individual runs](benchmarks/routed-turn.json) reached 30 steps per second with matching game states, 539–541 inputs per guest and zero frame gaps over 50 ms. This test skipped coordinator exits. The [earlier relay test](#keeping-a-spare-input-after-a-gap) had flagged higher upload. The [offline replay](#sending-fewer-copies-of-input-confirmations) isolates what changed with the shorter updates alone.

### Does the area preview help?

The [two-camp comparison](benchmarks/routed-rooms.html) repeats the same opening with and without area measurements. The [crowded test](benchmarks/routed-crowd.html) adds 80 ms of round-trip delay per link, up to 20 ms of variation each way and a 125 ms stall every 2.2 seconds. It uses 24 direct connections and 75 guests behind helpers. These are local runs.

| Three pairs per room, preview off → on | Slowest guest p95 | Middle guest p95 | Frame gap p95 | Whole room upload |
| --- | ---: | ---: | ---: | ---: |
| 10 players in two camps | 41.0 → 40.2 ms | 38.3 → 37.7 ms | 9.9 → 9.9 ms | 5.74 → 6.04 KB/s |
| 100 players in two camps | 56.1 → 62.6 ms | 38.7 → 37.7 ms | 11.1 → 11.2 ms | 272.53 → 271.86 KB/s |
| 100 players crowded under network stress | 414.0 → 433.9 ms | 316.5 → 326.7 ms | 10.1 → 10.1 ms | 342.09 → 339.73 KB/s |

The preview still runs every fight in every browser. There is no consistent speed benefit from switching it on. The [two-camp results](benchmarks/routed-rooms.json) flagged a delay increase for the slowest guest in the 100-player preview. Comparing ordinary ten-player rooms with an earlier recording also flagged CPU time rising from 74.64 to 84.83 ms per step. The runner returned exit code 2.

We repeated each warning with five matched pairs. Both checks passed on the repeat. The original measurements remain available above.

- In the [ten-player CPU check](benchmarks/routed-ten.html), we alternated ordinary rooms on the same two builds. The medians were 85.67 and 83.92 ms per step across all browser processes. Neither CPU nor delay changed enough for a clear difference. The [individual measurements](benchmarks/routed-ten.json) include one 70.21 ms run on the earlier build.
- In the [100-player preview check](benchmarks/routed-preview.html), the slowest guest's confirmation p95 changed from 55.5 to 56.2 ms. CPU changed from 180.71 to 181.66 ms per step and total upload from 271.77 to 272.11 KB/s. None of these changes reached the threshold. In [the ten games](benchmarks/routed-preview.json), the preview verified all 270,000 assigned inputs, including 104,813 on other browsers.

All 178,200 assigned inputs in two camps passed their checks, including 69,549 checked by other browsers. The [crowd results](benchmarks/routed-crowd.json) showed 157,506 completed checks out of 162,000 assigned. The other 4,494 were still unconfirmed when measurement stopped. None had missed its deadline or disagreed by that point. These are counts of the extra routing checks. The actual game states all agreed.

Compared with the [earlier crowded game](benchmarks/crowd-before.json), ordinary coordinator upload fell 8.1% from 71.08 to 65.33 KB/s. Total room upload fell 6.6% from 366.42 to 342.09 KB/s. The slowest direct guest had a confirmation p95 of 205 ms and the slowest forwarded guest had 414 ms. The latter was 425 ms in the earlier game. This change was too small for a clear gain. The lowest share with a separate confirmation was 89.65% in ordinary rooms and 89.05% in the preview. Four of six games fell below the optional 90% target.

All six crowd runs survived both exits. In ordinary rooms, the median time to recover was 1.62 seconds when paused and 1.58 seconds during play. The new coordinator lost one or two steps, at most 67 ms of gameplay. Nobody requested a full copy. All 98 survivors agreed after 100 further steps.

### Two minutes with 100 game copies

The [longer test](benchmarks/routed-sustained.html) used 100 full simulations and ten rendered views in two camps. Every guest sent 3,600–3,601 commands in the 120 measured seconds. Both games reached 1,400 active zombies and ran at 30 updates per second, with no frame gaps over 50 ms. The slowest guest's confirmation p95 was 55.5 ms in the ordinary room and 52.0 ms in the preview. The [two trials](benchmarks/routed-sustained.json) are a stability check. One pair is too small to judge a speed change.

Each game replaced the coordinating browser once while paused and once in combat. The active handoffs took 1.28 and 1.30 seconds. Neither lost a step or required a full copy, and all 98 survivors agreed after another 100 steps. The preview verified all 360,000 assigned inputs. Repeat this test locally with

```sh
npm run bench:multiplayer -- --players=100 --pairs=1 --seconds=120 --live-exit
```

### How the queue changed

The earlier results below show the progression from the original queue through two adjustments. Each comparison kept its own reference runs. Network conditions and browser scheduling change, so compare the paired columns within each test.

#### First adjustment to the input queue

The [five-pair comparison](benchmarks/queue.html) used the same release code on both sides except for [the input buffer](../src/input-buffer.ts). We alternated which build ran first. All five pairs improved with 100 players in two camps. Every guest sent 539–542 commands in the 18 measured seconds, with a target of 540. The [ten individual runs](benchmarks/queue.json) include the initial game checksums, settings and build identifiers.

| Median across five runs per build | Earlier queue | First adjustment |
| --- | ---: | ---: |
| Slowest guest's confirmation p95 | 105.8 ms | 54.9 ms |
| Middle guest's confirmation p95 | 81.5 ms | 38.6 ms |
| Predicted local draw p95 | 9.7 ms | 9.5 ms |
| Frame gap p95 | 11.1 ms | 11.3 ms |
| Browser CPU per step | 181.70 ms | 179.35 ms |
| Combined commands | 0% | 0.46% |
| Coordinator upload | 216.82 KB/s | 227.64 KB/s |
| Whole room upload | 271.25 KB/s | 280.49 KB/s |

The slowest guest's confirmation time fell 48%. The queue combines repeated movement and fire commands when a backlog persists. Whole-room upload rose 3.4% and coordinator upload rose just under 5%. The test found no clear change in browser CPU, drawing time or handoff time. The ten rendered views had no gaps above 50 ms during the five trials with the first adjustment. All 100 clients ran the game on the same Apple M5, so these numbers apply to this local test.

#### Checking the same change through TURN

The [first relay comparison](multiplayer.md#a-lost-relay-connection) was incomplete. A fresh [three-pair run](benchmarks/queue-turn.html) compared the same two builds over the internet through Cloudflare TURN. All 100 browsers ran a complete simulation on the same Mac. Each game had 99 confirmed relay links and ran at 30 steps per second. We skipped handoff in this comparison. Each guest sent 539–541 inputs in the measured 18 seconds.

| Median across three runs per build | Earlier queue | Faster local queue |
| --- | ---: | ---: |
| Slowest guest's confirmation p95 | 138.2 ms | 137.8 ms |
| Middle guest's confirmation p95 | 117.1 ms | 113.0 ms |
| Predicted local draw p95 | 9.7 ms | 9.7 ms |
| Frame gap p95 | 11.4 ms | 11.1 ms |
| Combined commands | 0.14% | 1.18% |
| Coordinator upload | 217.77 KB/s | 236.45 KB/s |
| Whole room upload | 272.30 KB/s | 287.14 KB/s |

The relay runs showed no clear improvement in confirmation time. The gate returned exit code 2 for a 1.04 percentage point increase in combined inputs, 8.6% more coordinator upload and 5.4% more total upload. The median round trip on the coordinator links varied from 32 to 40 ms. The [six trials](benchmarks/queue-turn.json) retain the measurements for each pair. The comparison measures game data before network overhead. It cannot determine billed relay bytes.

#### Keeping a spare input after a gap

If the coordinator runs out of fresh commands within two seconds of catching up, the next extra command can help cover a gap. The second adjustment keeps one spare for two seconds. A second spare can still drain. Changes in the last confirmed command have to be sent to every game copy, so repeated corrections can cost bandwidth.

In the [new five-pair local test](benchmarks/guard-direct.html) the slowest guest improved in every pair. Its median confirmation p95 fell from 101.5 to 56.7 ms, a 44% reduction. The middle guest went from 69.3 to 37.8 ms. Frame gaps stayed at 11.2 ms at p95 with no gaps above 50 ms. Whole-room upload rose from 270.48 to 273.68 KB/s, or 1.2%. The combined share was 0.07%. The [individual measurements](benchmarks/guard-direct.json) use the original queue as the reference. Each version had its own five games.

We repeated the comparison over [public TURN](benchmarks/guard-turn.html) for three pairs of 100-player games. Each guest sent 539–541 inputs. All 594 coordinator connections used TURN, and all 100 game copies agreed at the end of each run. Round trips measured at the end of the paired games were 34 and 35 ms, 37 and 37 ms, then 33 and 32 ms.

| Median across three runs per build | Original queue | With a spare input |
| --- | ---: | ---: |
| Slowest guest's confirmation p95 | 138.9 ms | 136.0 ms |
| Middle guest's confirmation p95 | 124.2 ms | 96.4 ms |
| Predicted local draw p95 | 9.6 ms | 9.6 ms |
| Frame gap p95 | 11.0 ms | 11.0 ms |
| Browser CPU per step | 203.98 ms | 203.35 ms |
| Combined commands | 0.16% | 0.82% |
| Coordinator upload | 217.29 KB/s | 228.38 KB/s |
| Whole room upload | 271.99 KB/s | 281.75 KB/s |

The middle guest improved in every pair. The slowest guest showed no clear improvement. Whole-room upload rose 3.6%. The coordinator sent 5.1% more, crossing the 5% threshold. The [six trials](benchmarks/guard-turn.json) returned a mixed result and exit code 2. We kept that warning.

We also tested the spare input with the area preview off and on. These reports predate the [shorter game updates](#sending-fewer-copies-of-input-confirmations).

- In [two camps](benchmarks/guard-rooms.html), both ten-player modes had a worst confirmation p95 of 41.8 ms. At 100 players the preview improved the slowest guest from 67.2 to 57.0 ms and made the middle guest slower, from 39.2 to 47.0 ms. Compared with the first adjustment, ordinary ten-player CPU per step rose from 78.54 to 86.35 ms. The 100-player ordinary game and preview each had a delay warning. See the [12 trials](benchmarks/guard-rooms.json). All 178,200 assigned inputs passed their checks.
- In the [stressed crowd](benchmarks/guard-crowd.html), ordinary confirmation p95 was 213 ms for the slowest direct guest and 448 ms for the slowest forwarded guest. Turning on the preview showed no clear improvement. All 162,000 assigned checks passed and all six games survived both exits. The [measurements](benchmarks/guard-crowd.json) show one or two steps lost, with zero requests for a full copy.

### Earlier area and recovery comparison

The [two-camp report](benchmarks/areas.html) and [crowded network report](benchmarks/crowd.html) show three matched pairs per row. Open the HTML files locally and select **Game over time** for ordinary rooms. Each cell below compares the original queue to the first adjustment with local saves for takeover. The worst guest is the player with the highest 95th percentile, or p95, in a run. At least 95% of that guest's confirmed inputs came back within that time. The table shows the median of those results across the three runs.

| Ordinary room | Worst guest | Median guest | Time to local draw | Frame gap | Whole room upload |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10 players in two camps | 41 → 42 ms | 39 → 37 ms | 8.8 → 8.6 ms | 9.9 → 9.9 ms | 5.85 → 5.78 KB/s |
| 100 players in two camps | 101 → 57 ms | 75 → 36 ms | 10.1 → 10.4 ms | 11.2 → 11.5 ms | 269.56 → 278.57 KB/s |
| 100 players at one gate under network stress | 425 → 422 ms | 332 → 318 ms | 8.4 → 8.6 ms | 9.7 → 10.2 ms | 366.42 → 365.07 KB/s |

In the 100-player two-camp test, the worst guest's confirmation time fell 43%. The queue combined 0.47% of inputs and room upload rose 3.3%. We also saw one gap over 50 ms across the 30 rendered views in the three ordinary games with the adjustment. All game copies agreed at the end of each run.

Select **Preview off vs on** to isolate the cost of the experiment in that build. In the 100-player two-camp trial, the preview added about 1% in total room upload. The first 10-player comparison flagged 9.3% higher browser CPU time with the preview. The [five-pair repeat](benchmarks/ten.html) did not reproduce that result. Its CPU medians were 86.38 ms and 85.65 ms per step, and input p95 changed from 40.9 to 41.4 ms. Room upload rose by 0.34 KB/s. Keep both readings in mind when comparing CPU on this machine.

Select **Preview over time** to compare the preview's own messages. They fell from 8.70 to 1.86 KB/s in the 100-player two-camp test, and from 15.41 to 3.68 KB/s in the crowded test. These savings apply to the extra area messages only.

The two-camp preview verified all 178,200 assigned inputs across both sizes. Other browsers checked 66,531 of them. In the stressed crowd, 161,998 of 162,000 assigned inputs had completed checks. No receipt missed its deadline or disagreed. All six crowd runs with the adjustment survived two departures. Mid-wave replacement took a median 1.62 seconds in ordinary rooms. The replacement lost one or two steps across the two modes and no one requested a full repair.

These are local tests on one Apple M5, using ten rendered views and an independent simulation for every player. The reference keeps the original queue and the first format for area messages. Both versions use the same fix for nearly tied candidates. The two-camp data [before](benchmarks/areas-before.json) and [after](benchmarks/areas.json) the change, and the stress data [before](benchmarks/crowd-before.json) and [after](benchmarks/crowd.json), include the machine, browser, test settings, source identifiers and all individual values.

### What forwarding costs

We also repeated the earlier 100-player crowded test with all 99 guests connected directly to the coordinator. Both tests added 80 ms of round-trip delay per link, 20 ms of variation and regular 125 ms stalls. The two configurations have separate reports because a different number of links changes the workload. These medians describe ordinary rooms.

| Route | Worst input p95 | Local draw p95 | Coordinator upload | Whole room upload | Mid-wave replacement |
| --- | ---: | ---: | ---: | ---: | ---: |
| [99 direct](benchmarks/direct.html) | 219 ms | 8.4 ms | 276.88 KB/s | 324.50 KB/s | 1.35 s |
| [24 direct, 75 via helpers](benchmarks/crowd.html) | 422 ms | 8.6 ms | 70.59 KB/s | 365.07 KB/s | 1.62 s |

Helpers reduced the coordinator's upload by about 75%. They added one more connection in each direction for forwarded guests. Under these delays, a forwarded guest could wait nearly twice as long for confirmation even when local movement looked responsive. Keep the existing direct connections when the coordinator has capacity. The number of browser hops and the use of TURN are independent. This test used local WebRTC and simulated delays. The [direct data](benchmarks/direct.json) includes the three pairs and both exits.

## What this benchmark caught

The first queue change shortened delays on stable links. It also tried to catch up while packets kept arriving in bursts. In the 100-player crowd test, the median coordinator upload went from 71.14 to 75.61 KB/s and combined samples rose from 5.26% to 6.45%. The regression check returned exit code 2. See [the initial results](benchmarks/first-baseline.json) and [the flagged change](benchmarks/crowd-first-try.json).

We kept the thresholds and workload unchanged. The [adjusted queue](../src/input-buffer.ts) keeps enough commands to cover gaps after a burst. The preview also stops sending empty receipts and sends compact area assignments. The [multiplayer notes](multiplayer.md#what-the-comparison-found) explain how the queue works.

In [the next test](benchmarks/before-rewind.json) the ordinary game was back to 70.85 KB/s and 5.24% combined. One preview trial also exposed a separate recovery problem. After the second exit, 44 browsers had seen two steps more than the elected coordinator. They all requested a fresh world. The median was zero repairs, so the report now highlights expensive individual runs. The first three files use the earlier test driver, before it could time local draws.

A separate two-camp trial finished with only one browser proposed for both fights. The runner rejected it. A [reproduction with 100 players](../test/placement.test.mjs) showed that nearly equal candidates can keep replacing each other before anyone has held the lead long enough. The planner now keeps measuring a healthy challenger within three points of the best. It still has to beat the incumbent by at least eight points and 15% for three decisions.

### Test a rare handoff directly

Run `npm run test:rewind` to recreate a specific recovery problem on local WebRTC. This uses 46 players, two rendered pages and 44 additional game copies. The test stops sending the last two updates to the only eligible replacement and closes the original browser. It then verifies the exact state at takeover and at least 40 more game steps for the 45 survivors.

The test compares the same build with and without local saves. It also forces a gap of 13 steps, outside the 12-step history, to check that a full copy still works. The byte count covers only full copies sent for repair. The normal handoff still needs signaling and a small state check. To save these results, pass `-- --out=tmp/rewind.json` with an unused filename.

In the [recorded run](benchmarks/rewind.json) the control needed 44 full copies totaling 2.28 MB. With the local saves it needed zero. All 45 survivors agreed. When we forced the 13-step gap, all 44 guests correctly requested full copies.

We checked the cost of those saves during normal play. The initial comparison to [a build without saves](benchmarks/areas-without-rewind.json) suggested 7.3% higher CPU time at 100 players. In a separate [five-pair test alternating builds](benchmarks/recovery.html), CPU per step went from 181.82 to 183.53 ms across all browser processes. The worst guest's input p95 changed from 53.5 to 51.1 ms. Neither change met the threshold for a repeated difference. Each full guest keeps up to two local saves in memory. The [data for those ten runs](benchmarks/recovery.json) includes the order of the builds.

## Run a comparison

Use the same machine and browser version with no other heavy work running. From the project root, install the development dependencies once.

```sh
npm ci
npx playwright install chromium
```

Start small. This runs six separate co-op games locally. It uses real WebRTC connections. It needs no Cloudflare account.

```sh
npm run bench:multiplayer
```

Add `-- --dry-run` to see the number of games, initial peer connections and seconds of play before running a benchmark. It checks the settings and any saved reference without starting browsers, contacting a service or writing a report. Setup, pauses for public joins and recovery add time. The runner ignores environment overrides for signaling and STUN. Only `--site` selects a public service.

Open the printed `report.html` in a browser. Choose a result in the overview or select it from the menu on a phone. **Show all pairs** reveals the individual runs behind each median. The page works offline. Save `report.json` as a reference. Each output folder also contains `run.json`, a log and a raw JSON file for each trial. Keep raw logs private. They can contain test room links.

If a game fails after collecting measurements, the runner prints a short explanation and saves `failure.json`. Check how many game copies agreed, the earliest and latest confirmed steps, guests outside the input target and missing links. A connection setup failure can happen before measurements exist. Check the last trial log in that case. The runner stops at a failed trial and leaves the remaining games unplayed.

For a before-and-after check with ten and 100 players, start with a new directory each time.

```sh
npm run bench:multiplayer -- --players=10,100 --out=tmp/before
# Now make the change to the game.
npm run bench:multiplayer -- --players=10,100 --out=tmp/after --against=tmp/before/report.json --gate
```

With `--against` the report adds **Game over time** and **Preview over time**. The first compares ordinary rooms across the two builds. The second compares the preview across builds, including its own traffic. **Off vs on** always compares the two modes in the current build.

A previous report must use the same test driver, machine description, Chromium build, room settings, seeds, initial game checksums, number of steps and connection counts. The game source can change. If a change deliberately alters the starting world or the test driver, collect a new reference and keep the earlier series separate.

On the original Mac with the same browser and Node versions, compare a new change directly with the saved two-camp results.

```sh
npm run bench:multiplayer -- --players=10,100 --against=docs/benchmarks/routed-rooms.json --gate
```

Each saved browser report shows a game identifier and test driver identifier at the bottom. The following comparisons all used driver `0d246acd8ea01307`. The filenames in the first column are relative to [the results folder](benchmarks).

| Report | Game build | What changed |
| --- | --- | --- |
| `areas-before`, `crowd-before` | `4807c40d020c537f` | Original queue and first area messages |
| `areas`, `crowd`, `direct`, `ten`, `recovery` | `3ef0da39e61c58fc` | First queue adjustment, compact area messages and local saves |
| `queue`, `queue-turn` | `2db757010ef06566` | Also clears combat notices when a menu opens |
| `guard-*` | `2123e0ff47bf9b03` | Keeps a spare input after a gap |
| `routed-*` | `9d80a201599968f1` | Skips copies of confirmation changes on links that do not need them |

The 100-player direct and TURN comparisons that alternate the input queue use `ffb6ca1ae5a90620` as the earlier version. It has the original queue, compact area messages and local saves. This separates the change in ordinary gameplay from changes to the area preview or recovery code. The ten-player CPU repeat uses `4807c40d020c537f` as the earlier version to match the run that raised the warning.

### Compare saved results offline

If you have two matching JSON reports, compare them without starting browsers or using TURN. The command rebuilds the comparison from the individual trial results. It prints a new report path and leaves both input files alone.

```sh
npm run bench:compare -- docs/benchmarks/areas-before.json docs/benchmarks/areas.json
```

Give the earlier file first. Add `--gate` to return exit code 2 for a repeated regression or a missed check. With these example files, the initial CPU warning in the ten-player preview triggers this check. Use reports from separate builds for this command. A run with `--alternate` already contains both builds.

### Alternate two builds

When two builds are available locally, test them in the same session. This helps check whether CPU use changed because of the game or because the computer was busier during one run. Point `--alternate` at a trusted earlier project directory that has its dependencies installed and the same test driver.

```sh
npm run bench:multiplayer -- --alternate=../earlier-game --players=100 --pairs=5 --gate
```

Each pair runs an ordinary room in both directories. The runner switches which build goes first in the next pair. Add `--preview` to test the preview in both builds. A difference in the test driver stops the command before the first room opens. Choose this method or `--against` for one run. The report's limits apply to the current build.

### Set a limit for every trial

Two slow builds can have similar results. To check a specific target, run `bench:limits` on a saved report. It runs offline and returns exit code 2 if even one selected trial exceeds a limit. It prints the worst result, the pair that produced it and how many trials failed. A limit equal to the measured value passes. A missing measurement fails the command.

```sh
npm run bench:limits -- docs/benchmarks/areas.json --players=100 --delay=120 --localDraw=16 --frame=16 --stalls=0
npm run bench:limits -- docs/benchmarks/crowd.json --mode=both --repairs=0 --liveExit=2500
```

These are example targets. The first checks ordinary rooms for input confirmation, predicted drawing and frame gaps in milliseconds, plus zero gaps over 50 ms. It catches the one long frame in the saved results. The second checks both modes for zero full repairs and at most 2.5 seconds to resume after a sudden exit. It needs a report with `--live-exit`. Use `--mode=preview` for preview games only. Run `npm run bench:limits -- --help` for all names and units.

Check the least responsive connection separately. The following limits require a separate reply for at least 90% of every guest's commands and no more than 15 commands per guest still in flight at the end.

```sh
npm run bench:limits -- docs/benchmarks/guard-direct.json --noSeparateReply=10 --maxPending=15
npm run bench:limits -- docs/benchmarks/crowd.json --mode=both --noSeparateReply=10 --maxPending=15
```

In the local five-pair run with the spare input, the lowest share was 98.52% and at most two inputs per guest were still in flight. Under the earlier test with delays and forwarding, four of six games failed the 90% check. The lowest share was 88.52%. This percentage counts all inputs sent. It can drop because some inputs are combined in one reply or because the trial ends while commands are still in flight. It does not measure packet loss. These two limits are optional and separate from the comparison between builds.

## Choose a workload

| Option | What it changes |
| --- | --- |
| `--layouts=split` | Two camps start far apart. The preview has to suggest separate owners and receive checks from another browser. This is the default. |
| `--layouts=crowd` | Everyone starts at the same gate. A single busy fight is hard to divide. |
| `--layouts=bridge` | Players move out from the center. Walls and players between camps make a clean split harder. |
| `--players=10,100 --render=10` | Ten full views at either size. The other 90 in the larger room still run independent game copies, move, shoot, send commands and apply game updates. |
| `--pairs=5 --seconds=18 --warmup=4` | Five pairs per size and layout. Each trial has four seconds of warmup and 18 measured seconds. Three pairs are the default. |
| `--seed=24819` | First seed. Each pair gets the next seed. |
| `--direct=24` | At most 24 first-level connections. Additional players use peer forwarding. |
| `--rtt=80 --jitter=20 --stall=125` | Add 80 ms round trip per link and up to 20 ms variation per send. Delay one game packet per connection by another 125 ms every 2.2 seconds. Messages retain delivery order. |
| `--live-exit` | After the paused replacement, close the next coordinator during combat. This needs at least three rendered views. |
| `--no-handoff` | Skip closing the first browser. |
| `--quiet` | Disable audio. |
| `--site=https://blockandhorde.com/ --relay` | Use the public signaling service and force TURN. The driver still loads the local game build. These runs consume real service usage. |

Multiple layouts can be combined with commas. Use `npm run bench:multiplayer -- --help` for all options. A single pair is a smoke test. Use at least three pairs for a performance decision. A representative local stress run is

```sh
npm run bench:multiplayer -- --players=100 --layouts=crowd --direct=24 --rtt=80 --jitter=20 --stall=125 --live-exit
```

Use local tests for repeated changes. For real TURN tests the runner spaces out room creation and large joins to respect the signaling limits. A public test still runs all the browsers on one machine. It cannot represent different devices, Wi-Fi networks or geographic regions. [Other scale tests](multiplayer.md) cover larger connection counts with fewer full game copies.

Open **TURN confirmed** in a relay report to check the network conditions for each pair. The runner checks the selected WebRTC path on every coordinator link and checks the reported route for every guest. Each network time is the median of the available round trips on those coordinator links at the end of one game. A zero or missing reading is excluded. These samples help explain variation between runs. They do not measure the extra hop through a helper or represent the entire game, and they do not count toward the performance score.

The network simulation delays calls to WebRTC in the test pages. Each link has a repeatable sequence for the changes in delay. Preview messages use a separate sequence. The browser's own connection statistics still reflect the underlying transport. The injected delay appears in the measured input confirmations. A path through another player experiences two links in each direction.

## How to read the numbers

One pair uses the same opening world, roster, seed and [scripted controls](../test/workload.ts). The game starts paused at step zero. It stops at a fixed step. We alternate which mode runs first. Each trial has a fresh room code. That code can change the suggested owners of quiet areas. WebRTC and browser scheduling also affect when a command arrives. The game states must agree **within each room**. Different runs can end with different kills. [The replay test](../test/area-routing.test.mjs) also uses an identical order of inputs and checks every step and packet across modes.

The 95th percentile, or **p95**, is the value at or below which 95% of samples fall. Compute input p95 for **every guest**, including unrendered ones. Compute frame p95 for each rendered view. Except for the median guest row, the delay and frame rows use the worst of those clients for that run. Compare the median of the run results across trials.

| Metric | What it measures | Flag a change above the larger of |
| --- | --- | --- |
| Input delay, worst p95 | Time from submitting a command to seeing it acknowledged in an ordered step. Local prediction can display movement sooner. | 5 ms or 8% |
| Input delay, median p95 | The middle guest's input p95. This shows whether a change affects the typical player. | 5 ms or 8% |
| Local draw | Time from submitting a command to finishing the next draw with an active predicted player. Worst p95 across rendered guests. It excludes time before input sampling, time down and the display's own delay. A draw can show the player holding still. | 1 ms or 10% |
| One hop and two hops | For rooms with forwarding, show input p95 separately for guests connected to the coordinator and guests connected through a helper. Either path can use TURN. | 5 ms or 8% |
| Combined samples | Share of commands covered by a later reply without their own confirmation. Samples still in flight at the end are excluded. This checks whether latency improved by ignoring inputs. | 1 percentage point or 15% |
| Time between frames | Browser animation callback gaps on rendered views. | 1 ms or 10% |
| Gaps over 50 ms | Total long gaps across all rendered views in a trial. | 1 frame or 10% |
| Browser CPU per step | Processor time across all Chromium processes divided by game steps. Several CPU cores can run at once. | 1 ms or 5% |
| Coordinator upload | Application data sent by the main browser during measured play. | 0.25 KB/s or 5% |
| Whole room upload | All outgoing WebRTC application data, including each forwarded copy. | 0.5 KB/s or 5% |
| Area preview upload | Preview data across all browsers when comparing two preview versions. | 0.05 KB/s or 5% |
| Paused handoff | Closing the coordinator to the replacement taking over a paused game. | 200 ms or 10% |
| Mid-wave handoff | Time until all rendered survivors are in the game after losing the replacement during play. We check all game copies again after 100 more steps. | 250 ms or 10% |
| Progress lost | Game steps between the last sent update and the state the new coordinator took over. | Any repeated change |
| Full repairs after exit | Requests for full copies after a mid-wave exit. | Any repeated change |

CPU and whole-room byte counts include warmup. Upload uses 1,000 bytes per KB and excludes WebRTC headers, network overhead and WebSocket signaling. A browser CPU result of 180 ms per step means the sum across many processes. It can coexist with a game running at 30 steps per second. These byte totals cannot be used directly for a Cloudflare bill.

A change must exceed its limit in the median and in at least two thirds of matched pairs, in the same direction. These are engineering thresholds. They do not establish statistical confidence. **Similar** means no repeated change above the threshold. Both versions may still feel slow. Repeat borderline cases with more pairs. A faster frame rate cannot cancel an upload regression.

**Check individual runs** calls out full repair requests, a peak in progress lost or extra frame gaps over 50 ms, even if they happen once. These warnings also appear on the command line and in the JSON file under `peaks`. The timing check keeps its original rules. A passing result can still contain an expensive recovery.

The preview also checks which area would receive each player's command on each simulation step. A player holding the same buttons can contribute many checks. These counts differ from the number of input replies. A receipt is due every two seconds for an owner with work. The report lists any assigned inputs still outside a completed check when measurement stops. An overdue receipt is a separate warning.

Open **How often could browsers share the work?** to see how many decisions suggested at least two distinct owners for active fights and how long the planning took. These results cover up to 120 recent decisions per trial after warmup. The count excludes idle areas. Corrected area addresses count all observed guest inputs, including warmup. A player can cross a boundary while the command travels. The match always uses the confirmed position before the step. These extra measurements describe the preview. They cannot establish a saving from shared simulation.

- Each guest must send within 5% of the planned number of inputs at 30 per second. A client can receive every step and still stop sending controls when the test machine runs out of resources. Each report shows the smallest and largest guest input counts per trial.
- A failed trial, missing data, divergent game state, mismatched routing receipt or incompatible comparison fails the command. No passing score is given to an incomplete run.
- With `--gate`, a repeated regression in any comparison or a missed routing receipt returns exit code 2. Without it, the results are still visible. Fewer than three pairs can only produce a sample.
- The driver requires every player to move and shoot, all copies to agree and each rendered browser to average at least 55 frames and 28 game steps per second with p95 frame gaps below 25 ms. A successful handoff also checks that survivors agree. Passing those checks alone does not demonstrate a speedup.

To recreate a report from an existing trial directory after changing the report layout, run `node test/bench-report.mjs tmp/after tmp/before/report.json`. Omit the previous JSON path for a standalone comparison.
