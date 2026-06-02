# Block & Horde Development

This guide is for contributors working in this repository. Operator deployment
instructions live in [README.md](README.md) and [docs/setup.md](docs/setup.md).
Product, stack, gameplay, protocol, and simulation rules live in `docs/` and are
the canonical source of truth.

## Required Tooling

- Node.js `>=22.12.0`
- Bun `>=1.3.11`
- Rust `>=1.86`
- Rust `wasm32-unknown-unknown` target
- `wasm-bindgen-cli` matching the version used by the Rust/WASM build scripts
- Chrome or Chromium for multi-client browser validation
- Wrangler, installed through the project dev dependency and run with
  `bun x wrangler`
- Cloudflare account access for deploys and deployed network validation

Install dependencies from the repository root:

```bash
bun install
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.121 --locked
```

## Local Commands

Run the local multiplayer development server:

```bash
bun run dev
```

The public local app URL is `http://127.0.0.1:8787`. The dev command runs Nuxt
with HMR behind a local Wrangler Worker proxy, so room creation and invite links
use the same Durable Object signaling path as the Cloudflare Worker build.

Build the Cloudflare Worker package:

```bash
bun run build:cloudflare
```

Build the current browser-loadable Bevy gameplay runtime:

```bash
bun run build:game-bevy
```

Check and test the Bevy and Lightyear runtime:

```bash
bun run check:game-bevy
bun run test:game-bevy
```

Preview the generated production Worker locally with Wrangler:

```bash
bun run preview:cloudflare
```

## Validation Commands

Run the required validation before handing off code or documentation changes:

```bash
bun run lint
bun run typecheck
bun run build:game-bevy
bun run test:game-bevy
bun run test
bun run validate:cloudflare
bun run smoke:worker
bun run validate:multi-client
bun run format:check
```

`bun run validate` runs the full local validation path: lint, typecheck, the
Bevy Rust/WASM build, Rust and Vitest tests, Cloudflare dry-run validation,
Worker smoke checks, the multi-client browser room smoke, Rust formatting
checks, and `git diff --check`:

```bash
bun run validate
```

Run the two-browser room harness against an already running local dev server:

```bash
bun run validate:multi-client -- --url http://127.0.0.1:8787
```

Without `--url`, the harness starts `bun run dev` and uses
`http://127.0.0.1:8787`.

For host/guest movement, ammo, or multiplayer smoothness work, also run the same
room flow with harness-only DataChannel impairment:

```bash
bun run validate:multi-client:latency
```

The latency command uses the `wan` profile: 110 ms one-way delay, up to 45 ms
jitter in either direction, and 2% loss on the unreliable `bh-state-v1` channel.
The reliable control channel is delayed and jittered but not dropped. Use
`--network-profile wifi`, `--network-profile rough`, or explicit overrides such
as `--network-latency-ms`, `--network-jitter-ms`, and
`--network-state-loss-percent` to test other conditions.

For large-room transport work, run the in-process room scale harness:

```bash
bun run validate:room-scale
```

The default target is 100 online fighters under a 100 ms maximum host-step
budget. The harness uses fake signaling and fake peer connections, but real
Bevy Lightyear gameplay sessions and binary room transport. Fake DataChannel
delivery is asynchronous so host-step timing measures host work rather than
guest receive processing. Use `BLOCK_AND_HORDE_ROOM_SCALE_GUESTS` to probe other
counts. Failing scale runs print the fighter count, tick count, maximum
host-step duration, and average host-step duration.

If Chrome is not in a standard location, set `CHROME_PATH` or pass `--chrome`:

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun run validate:multi-client -- --url http://127.0.0.1:8787
```

Commands that deploy to Cloudflare or prove deployed network behavior require a
Cloudflare account with the required services. Local validation verifies the dev
Worker proxy, generated Worker config, command shape, signaling route, Durable
Object path, direct WebRTC room flow, and game route mount.

## Backlog Workflow

This repository uses Backlog.md for task management. Search existing tasks before
creating new work, keep task status and notes current while working, and close
tasks only after acceptance criteria and Definition of Done are satisfied.

For tracked work, include the task ID in related commits or pull requests.

## Repository Policy

Treat `docs/` as authoritative during this design phase. If code and docs
disagree, update the requested surface only when the task scope allows it and
flag any remaining mismatch.

Do not add fallback behavior, backward-compatibility behavior, legacy adapters,
shims, dual-read paths, dual-write paths, or alternate runtime contracts unless
the user explicitly requests them. When a model or contract changes, update
callers to the canonical shape directly. If data migration is needed, use an
explicit migration or backfill plan instead of runtime compatibility behavior.

Assume other contributors may be editing nearby files. Inspect the worktree
before staging, committing, or reverting. Do not overwrite, revert, or clean up
changes you did not make unless explicitly coordinated.
