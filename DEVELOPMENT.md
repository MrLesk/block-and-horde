# Block & Horde Development

This guide is for contributors. Operator deployment instructions live in
[README.md](README.md) and [docs/setup.md](docs/setup.md). Product and runtime
contracts live in `MANIFESTO.md` and `docs/`.

## Required Tooling

- Node.js `>=22.12.0`
- Bun `>=1.3.11`
- Rust `>=1.89`
- Rust target `wasm32-unknown-unknown`
- `wasm-bindgen-cli` 0.2.121
- Wrangler through the project dev dependency

Install dependencies and the WASM target:

```bash
bun install
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.121 --locked
```

## Local Development

Run Nuxt HMR behind the local Wrangler proxy:

```bash
bun run dev
```

The public local URL is `http://127.0.0.1:8787`. Nuxt defaults to the internal
origin `http://127.0.0.1:3000`. Override the ports with
`BLOCK_AND_HORDE_DEV_PORT` and `BLOCK_AND_HORDE_NUXT_DEV_PORT` when necessary.

The proxy runs the project-owned Worker and the same SQLite Durable Object used
in production. Signaling sockets hibernate while idle. No gameplay packet or
health ping enters the Worker.

## Build And Validation

Build the Rust crate and generate its browser package:

```bash
bun run build:game
```

Regenerate the reviewed spitter, canonical tool, and projectile runtime exports
from their committed source sheets with:

```bash
bun assets/source/game/v1/export-task-107-5-assets.mjs
```

The generated JavaScript loader and optimized release WASM are written to
`public/game-runtime/`. They are ignored build artifacts and must not be edited
or committed.

Run focused checks:

```bash
bun run lint
bun run typecheck
bun run typecheck:worker
bun run check:game
bun run test:game
bun run test:app
bun run test:cloudflare
bun run smoke:presentation
bun run smoke:online
bun run smoke:scale
bun run format:check
```

Build and validate the Cloudflare package:

```bash
bun run build:cloudflare
bun run validate:cloudflare-config
bun run validate:cloudflare
bun run smoke:worker
bun run smoke:online
bun run smoke:scale
```

`validate:cloudflare` builds the static Nuxt shell, checks the root Wrangler
configuration, and runs a deployment dry-run for the project-owned Worker.
`smoke:worker` starts that package locally, verifies static route
fallback for `/`, `/game`, `/lobby/host`, and `/invite/[roomCode]`, fetches the
generated Nuxt client script, stylesheet, JavaScript game loader, and WASM
binary, proves those requests bypass Worker code, and creates, joins, and
relays an SDP offer through a real hibernating signaling room.
`smoke:presentation` uses the cached Playwright Chromium to mount Bevy, submit a
host snapshot, and verify that home/game route changes reuse one persistent
canvas. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` when Chromium is cached elsewhere.
`smoke:online` opens isolated host and guest browser contexts, proves a
Cloudflare STUN server-reflexive candidate, delays and drops binary state while
the guest keeps playing, and verifies pause, results, restart, and guest-leave
behavior. It also forces direct setup failure, checks the unsupported-network
view, retries the same room with a fresh peer connection, and confirms the
failed membership was removed.
`smoke:scale` opens one host and seven guests in isolated browser contexts and
requires all eight clients to present the same host-authored fighter set.
Install the matching browser on a clean machine with:

```bash
bun x playwright-core install chromium
```

Run the complete validation chain:

```bash
bun run validate
```

## Backlog Workflow

Use the Backlog.md CLI for task reads and updates. Keep the implementation plan,
acceptance criteria, notes, and final summary synchronized with the work. Commit
task metadata with the related implementation using the task ID and title.

## Repository Policy

Treat `MANIFESTO.md` and `docs/` as authoritative. Do not introduce alternate
runtime contracts, fallback transports, compatibility adapters, or duplicate
renderers. Preserve unrelated worktree changes and stage only task-owned files.
