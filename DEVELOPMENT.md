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
- `wasm-bindgen-cli` matching the version in `scripts/build-game-core.mjs`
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

Build the browser-loadable Rust/WASM game core:

```bash
bun run build:game-core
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
bun run build:game-core
bun run test:game-core
bun run test
bun run validate:cloudflare
bun run smoke:worker
git diff --check
```

`bun run validate` runs lint, typecheck, tests, and the Cloudflare dry-run
validation:

```bash
bun run validate
```

Run the two-browser room harness against an already running local dev server:

```bash
bun run validate:multi-client -- --url http://127.0.0.1:8787
```

Without `--url`, the harness starts `bun run dev` and uses
`http://127.0.0.1:8787`.

If Chrome is not in a standard location, set `CHROME_PATH` or pass `--chrome`:

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" bun run validate:multi-client -- --url http://127.0.0.1:8787
```

Commands that deploy to Cloudflare or prove deployed network behavior require a
Cloudflare account with the required services. Local validation verifies the dev
Worker proxy, generated Worker config, command shape, signaling route, Durable
Object path, direct WebRTC room flow, and game route mount.

## Backlog Workflow

This repository uses Backlog.md for task management. Before creating, executing,
or finalizing tracked work, read the Backlog MCP workflow overview and the
specific execution or finalization guide that applies.

For tracked tasks:

1. Use Backlog MCP tools instead of editing `.backlog/tasks/*.md` directly.
2. Search existing tasks before creating new work.
3. Mark the task `In Progress`, assign yourself, and record the implementation
   plan in the task before editing files.
4. Keep acceptance criteria and implementation notes current as work completes.
5. When the task is complete, check acceptance criteria and Definition of Done,
   write a final summary, and set the task to `Done`.

Do not commit unless the user asks. When committing task work, include the
related `.backlog/tasks/task-*.md` file in the same commit and use the task
message format from `AGENTS.md`.

## Repository Policy

Treat `docs/` as authoritative during this design phase. If code and docs
disagree, update the requested surface only when the task scope allows it and
flag any remaining mismatch.

Do not add fallback behavior, backward-compatibility behavior, legacy adapters,
shims, dual-read paths, dual-write paths, or alternate runtime contracts unless
the user explicitly requests them. When a model or contract changes, update
callers to the canonical shape directly. If data migration is needed, use an
explicit migration or backfill plan instead of runtime compatibility behavior.

Assume other agents may be editing nearby files. Inspect the worktree before
staging, committing, or reverting. Do not overwrite, revert, or clean up changes
you did not make unless the user explicitly asks for that operation.
