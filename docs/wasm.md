# Would Rust or Bun speed up Block & Horde?

**Keep the game in TypeScript for now.** Rust saved about five microseconds per step in a test with 1,000 zombies. A microsecond is one thousandth of a millisecond. We have about 33 milliseconds for one step. The multiplayer tests showed much smaller gains and some slowdowns. Bun’s ahead-of-time compiler sped up the WASM route finder by 17.5% in a native program. Players cannot run that program on our website.

[Open the interactive report](benchmarks/wasm.html) in a local browser. It works offline. Select a workload and browser, or expand the tables to inspect individual runs. The [simulation data](benchmarks/wasm-core.json), [1,000-player replays](benchmarks/wasm-scale.json), [match data](benchmarks/wasm-rooms.json) and [native Bun results](benchmarks/wasm-bun.json) include the timing samples.

The [co-op coordinator](regions.md#inside-one-browser) now runs the TypeScript game in a Web Worker. The language experiments below keep the coordinator on the page for every variant. This keeps the cost of sending messages between threads out of the comparison. Run `npm run bench:coordinator` to measure the effect of the worker separately.

## Comparing all builds with the same baseline

The [side-by-side table](benchmarks/wasm.html#comparison) starts with the current game in Chromium. It shows the median for each version, then divides the change in time by the baseline median. A minus sign means the task took less time. The detailed sections compare paired rounds instead, so the percentages can differ.

- Choose **Chromium** or **WebKit** to compare the two browser versions with Bun’s native executables. The last two columns stay fixed. All versions use the same workloads on the same Mac, but changing from a browser to Bun also changes the runtime.
- Choose **Bun JIT** to run the comparison entirely within Bun. The first two columns then use Bun’s normal just-in-time compilation. This view separates the effect of adding Rust from the effect of compiling the game ahead of time.

For example, the 100-player replay with two camps took 231.39 microseconds per step in Chromium. Rust/WASM brought that down to 203.89. Native Bun AOT took 237.21 with TypeScript alone and 194.76 with Rust. Moving from browser Rust to the fastest native build would save about 0.009 milliseconds per step on this workload. Those timings exclude time spent waiting for other players.

## What moved to Rust

WebAssembly (WASM) lets a browser run compiled Rust alongside JavaScript. We tried two ways of dividing the work.

- **TypeScript** runs the current simulation, compiled to JavaScript.
- **Rust routes** calculates which player to follow and the distance to reach them, including paths around walls.
- **Rust horde** also decides ordinary one-cell movement, bites and hits on barricades. JavaScript applies actions in order. In version 13 it finishes the current Rust batch before it handles a Colossus stride or a Lasher attack. The next batch sees the resulting positions and health. The measurements below predate these new enemies.

The game still handles controls, timers, damage, building, loot, waves, backups and network messages in TypeScript. Each browser in charge of an area gets its own Rust memory. The module used 448 KiB per instance and was 7,625 bytes before compression or 3,762 bytes with gzip. These are the module's sizes alone. The extra JavaScript that connects it to the game also has a cost.

The [Rust code](../game-core/src/lib.rs) has no third-party dependencies. The [test adapter](../test/wasm/adapter.mjs) installs the experiment on fresh simulation instances. It shares the map buffers with Rust and only copies zombies due to act. It uses private game fields and supports the current simulation, excluding legacy order playback. Production builds never load the adapter or compile Rust.

## Identical work in two browsers

These are the median times per step on an Apple M5 Mac in microseconds. The percentage compares Rust horde with TypeScript within each round, then takes the median of those percentages. It can differ slightly from dividing two column medians.

| Browser | Workload | TypeScript | Rust routes | Rust horde | Rust horde time |
| --- | --- | ---: | ---: | ---: | ---: |
| Chromium | 1,000 zombies | 15.70 | 12.90 | 10.77 | 31.7% less |
| Chromium | 20 players | 771.94 | 745.56 | 740.56 | 3.9% less |
| Chromium | 100 in two camps | 231.39 | 207.22 | 203.89 | 11.1% less |
| Chromium | 100 in one crowd | 225.00 | 209.44 | 208.61 | 5.5% less |
| Chromium | 1,000 in two camps | 341.67 | 327.78 | 331.67 | 3.1% less |
| Chromium | 1,000 in one crowd | 498.75 | 487.50 | 488.33 | 2.2% less |
| WebKit | 1,000 zombies | 19.33 | 20.33 | 13.67 | 32.6% less |
| WebKit | 20 players | 905.56 | 908.33 | 886.11 | 2.1% less |
| WebKit | 100 in two camps | 347.22 | 338.89 | 347.22 | Tied |
| WebKit | 100 in one crowd | 319.44 | 327.78 | 333.33 | 3.4% more |
| WebKit | 1,000 in two camps | 380.56 | 388.89 | 388.89 | 0.7% more |
| WebKit | 1,000 in one crowd | 533.33 | 545.83 | 533.33 | Tied |

The first workload runs the existing 1,000-zombie benchmark with two moving players who take no damage. Each batch covers ten games of 150 steps. Rust horde finished sooner in all 12 rounds in both browsers. Moving only route finding to Rust took longer in WebKit. The report also includes 384 uncached route queries per batch.

For multiplayer, we recorded every message needed by the browser with the most zombie decisions. For 20 and 100 players we replayed 180 steps of that browser’s work, including incoming messages, simulation, view preparation and outgoing data. The 20-player room used one area in wave 12. The 100-player rooms split work across 13 areas in wave 1 for two camps and wave 12 for one crowd. This explains why one browser can do more work with 20 players than with 100. Compare versions within a row.

For 1,000 players we used the [two existing layouts](regions.md#many-players-in-one-process) in wave 1. We simulated all 1,000 players in memory and replayed one browser at a time. With work split across 100 areas, the busiest area for zombies made 860 decisions in 180 steps for two camps and 549 in 120 steps for one crowd. We checked 10,464 and 10,173 outgoing messages respectively. These measurements tell us how much work one device did. They cannot establish that 1,000 devices can play together in real time.

As a check, we also replayed the owner with the most traffic in each crowded room. Neither owner made a zombie decision. At 100 players Rust horde saved 0.1% in Chromium and took 1.3% longer in WebKit. At 1,000 players both differences were below 0.5%. Small changes of that size can happen even when there is no zombie work to speed up.

We used Playwright Chromium 149.0.7827.55 and WebKit 26.5 on the same Mac. Each version got a fresh page per round. All six possible orders ran twice. We rotated the workloads and took the middle of five timed batches after three warmups. The timer includes the first route graph copy, packing, calls between JavaScript and WASM, and applying decisions. It excludes compilation, initial setup, drawing pixels and network wait time. WebKit here is a desktop test browser. We have no measurements from an iPhone. Firefox failed to launch on this Mac.

## Local multiplayer

All **36 matches** passed the [existing timing checks](../test/region-measurements.mjs). Every area ran at 30 steps per second. The 20-player matches had one area and three backup copies. The 100-player matches had 13 areas and 39 backup copies. We paused each game after measuring and checked that every copy matched its owner.

For each player, we measured the time by which 95% of input confirmations arrived. A confirmation tells the player that the simulation received an input. The player can see movement sooner because the game predicts it locally. We found the typical player and the slowest player in each match. These times in milliseconds are the medians across six matches per version.

| Players | Whose replies | TypeScript | Rust routes | Rust horde |
| ---: | --- | ---: | ---: | ---: |
| 20 | Typical | 175.95 | 177.30 | 174.50 |
| 20 | Slowest | 191.95 | 193.35 | 191.40 |
| 100 | Typical | 212.50 | 210.30 | 209.55 |
| 100 | Slowest | 322.75 | 317.00 | 326.65 |

At 100 players Rust horde beat TypeScript for the typical player in three of six paired rounds. TypeScript ranged from 202.7 to 219.3 ms and Rust horde from 206.7 to 226.5 ms. The difference between the two medians is small compared with the changes from match to match. The slowest screen in each match had a 95th percentile frame interval of 10 ms in all three versions.

We measured eight seconds of play per match using local Chromium browsers with real WebRTC connections. Each link had 40 ms of added round-trip delay and up to 6 ms of variation each way. A message may travel over several links. All players moved and fired. Ten drew the game and the rest ran in groups of up to eight in other tabs. We used one browser process at 20 players and five at 100. Scheduling can change the outcome of each live game. These are short local comparisons. Internet conditions, long sessions and low-powered devices need separate tests.

The next place to measure is the time between sending an input and receiving the view that confirms it. At 100 players, the middle player received 18 camera updates per second in all three versions while the simulation ran at 30 steps per second. Recording how long the input spends waiting for the next update, backup receipts and each network hop would show where the delay comes from.

## Bun’s experimental compiler

Bun usually compiles busy code while the program runs. This is called just-in-time compilation (JIT). Its [ahead-of-time compiler](https://bun.sh/docs/compiler/aot) (AOT) does that work when we build the executable. It can also compile [WASM that it can find at build time](https://bun.com/docs/compiler/compatibility#webassembly).

We tested both modes of Bun `1.5.0-canary.1+ab8007bad`. On this Mac even `bun compile --target=browser` produced an ARM64 Mac executable. With `bun build --aot --target=browser` the compiler required `--compile`. It rejected `bun compile --target=wasm`. These numbers apply to a local native program. Switching the website’s build command cannot give the game these results.

**The [direct WASM test](benchmarks/wasm-kernel.json) took 17.5% less time with AOT.** A pair of searches took 52.96 microseconds with JIT and 43.71 with AOT. AOT was faster in all 12 rounds. We used the same WASM module and 384 starting tiles per batch. For each tile we wrote the target position and called the two Rust searches directly. We checked every distance and target against the TypeScript implementation before timing.

The complete 1,000-zombie simulation took 14.1% longer with AOT. The native multiplayer replays with Rust took 24.7–30.4% less time at 100 players and 13.7–16.6% less at 1,000 for the owners making the most zombie decisions. Some of that gain comes from compiling the JavaScript around the WASM. At 1,000 players the browser with the most network traffic had zero zombie decisions, yet its replay still took 10.9% less time with AOT.

Here TS means the TypeScript version. Rust includes both route finding and zombie decisions. Values are microseconds per step or pair of route searches. The percentage is the median change across paired rounds. A win means the AOT version finished sooner with the same Rust module.

| Workload | TS JIT | TS AOT | Rust JIT | Rust AOT | Rust AOT time vs Rust JIT | AOT wins with Rust |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Route finding | 51.38 | 88.98 | 53.87 | 45.18 | 15.9% less | 12/12 |
| 1,000 zombies | 17.02 | 29.75 | 13.27 | 15.16 | 14.1% more | 0/12 |
| 20 players | 712.73 | 710.69 | 727.74 | 658.57 | 8.9% less | 12/12 |
| 100 in two camps | 290.09 | 237.21 | 284.89 | 194.76 | 30.4% less | 12/12 |
| 100 in one crowd | 277.40 | 224.17 | 269.29 | 201.62 | 24.7% less | 12/12 |
| Most traffic at 100 | 341.51 | 281.82 | 341.75 | 281.43 | 17.7% less | 12/12 |
| 1,000 in two camps | 342.07 | 315.36 | 341.64 | 290.91 | 13.7% less | 11/12 |
| 1,000 in one crowd | 498.21 | 441.98 | 500.02 | 418.11 | 16.6% less | 12/12 |
| Most traffic at 1,000 | 860.21 | 750.46 | 845.74 | 749.58 | 10.9% less | 12/12 |

Look across the two AOT columns to see the effect of adding Rust within a native build. In the 100-player replay with two camps it saved about 0.042 ms per step. In the 1,000-player replay with the most traffic it saved about 0.001 ms. These are small parts of a 33 ms step. The measurements give us no reason to introduce an installed client or a dedicated server.

Each build used the same TypeScript sources and the same Rust module as the browsers. We imported the WASM file directly, compared its SHA-256 digest and ran the executables from a temporary folder before recording the matches. During the measured runs each pair of processes read identical recordings from that folder. Each program checked all expected replies before timing and checked the final state after every batch.

We alternated which executable ran first, varied the order of the three simulation modes and rotated the workloads. The table shows medians across 12 pairs, with five batches per round and three warmups. We excluded startup, compilation and disk access. JIT can optimize different functions in different rounds. Real games last longer than the six seconds of play in the longer replays, so these results apply to the tests shown.

## Checks for gameplay changes

The optional tests compare state after every step, including 600 steps with 1,000 zombies and changing walls. They also cover target ties, large IDs, wall pressure, spikes, attacks in the same step and players going down.

In four scripted games with 20, 32, 100 and 100 players, each Rust version produced the same 146,520 packets as TypeScript, in order and byte for byte. The tests compared every area's state and rebuilt matches from backups after removing an owner. Separately, each timed browser replay first checked all outgoing packets against the recording. A [ten-player browser match](benchmarks/wasm-turn-10.json) also passed with one connection using a local TURN relay. A relay forwards messages when browsers cannot connect directly. A separate [WebKit game](benchmarks/wasm-webkit-10.json) with ten players also ran at 30 steps per second.

In a [100-player recovery test](benchmarks/wasm-recovery-100.json), one player joined mid-wave and left. We then disconnected an area owner and its first backup at the same time. Game updates resumed in 942 ms. The two missing seats were released after 8.77 seconds in total. Every active area still used Rust, and all backups agreed for the remaining 98 players. This was one recovery run. An earlier attempt stopped before either failure because the test adapter rejected a late viewer. The adapter now checks only for a running area on that new device.

## Repeat the experiment

Use Node 24, the project dependencies (`npm ci` on a fresh checkout), a stable Rust toolchain with Cargo, and Playwright's browsers. The saved run used Rust 1.91.1. Install the extra targets once.

```sh
rustup target add wasm32-unknown-unknown
npx playwright install chromium webkit
```

Run these commands from the repository root, one at a time. Leave the machine idle during timing. The live comparison starts up to five local browser processes. It needs no public room or paid relay.

```sh
npm run test:wasm
npm run bench:wasm -- --engines=chromium,webkit --rounds=12 --warmups=3 --samples=5 --out=wasm-core.local.json
npm run bench:wasm:rooms -- --players=20,100 --rounds=6 --seconds=8 --out=wasm-rooms.local.json
npm run bench:wasm:report -- --core=wasm-core.local.json --rooms=wasm-rooms.local.json --out=wasm.local.html
```

For the relay, WebKit and double departure checks, run these separately.

```sh
npm run test:regions -- --auto --instant --steady --combat --players=10 --seconds=4 --rtt=40 --wasm=horde --loopback-turn --gate
BROWSER=webkit npm run test:regions -- --auto --instant --steady --combat --players=10 --seconds=4 --rtt=40 --wasm=horde --gate
npm run test:regions -- --auto --players=100 --instant --combat --two-exits --abrupt --seconds=10 --rtt=40 --gate --links=100 --cohost=6 --wasm=horde
```

For a shorter trial, use `--engines=chromium --rounds=3` in the simulation and `--rounds=3` for the matches. To rebuild the saved report from its JSON files, run `npm run bench:wasm:report`. This last command needs no Rust compiler or browser. It checks the module, machine, sample counts, run order, summaries and timing failures before writing `wasm-report.html`.

### Add the large replays and Bun

The 1,000-player recordings can take several minutes to prepare and use more memory. Run this in addition to the browser commands above.

```sh
npm run bench:wasm -- --large --engines=chromium,webkit --rounds=12 --out=wasm-scale.local.json
```

The native test needs a Bun build with `--aot` support. To use the exact canary from this run on an Apple Silicon Mac, install the binary in a temporary project folder. This leaves your normal Bun unchanged. Other platforms need their corresponding Bun binary.

```sh
npm install --prefix tmp/bun-test --ignore-scripts --no-save --no-package-lock @oven/bun-darwin-aarch64@1.4.5-canary.20261213.1
BUN_TEST="$PWD/tmp/bun-test/node_modules/@oven/bun-darwin-aarch64/bin/bun"
npm run bench:wasm:bun -- --bun="$BUN_TEST" --large --rounds=12 --out=wasm-bun.local.json
npm run bench:wasm:bun -- --bun="$BUN_TEST" --kernel --rounds=12 --out=wasm-kernel.local.json
npm run bench:wasm:report -- --core=wasm-core.local.json --scale=wasm-scale.local.json --rooms=wasm-rooms.local.json --bun=wasm-bun.local.json --kernel=wasm-kernel.local.json --out=wasm.local.html
```

Set `WEBKIT_PATH` to a Playwright WebKit launcher if you use a separate installation. The saved WebKit run used Playwright’s `webkit-2272` build. The report checks that the two browser runs and Bun recorded the same module, cases and batch counts. Use the same dimensions for every replay. The live WebRTC matches can have their own number of rounds. The direct search check (`--kernel`) is a separate measurement.
