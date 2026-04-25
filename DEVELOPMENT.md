# Block & Horde Development

This guide is for contributors working in this repository. Operator deployment
instructions live in [README.md](README.md) and [docs/setup.md](docs/setup.md).
Product, stack, gameplay, protocol, and simulation rules live in `docs/` and are
the canonical source of truth.

## Required Tooling

- Node.js `>=22.12.0`
- pnpm `>=10.29.2`
- Chrome or Chromium for multi-client browser validation
- Wrangler, installed through the project dev dependency and run with
  `pnpm exec wrangler`
- Cloudflare account access for Worker secret writes, deploys, and deployed
  network validation

Install dependencies from the repository root:

```bash
pnpm install
```

## Local Commands

Run the Nuxt development server:

```bash
pnpm dev
```

Build the Cloudflare Worker package:

```bash
pnpm build:cloudflare
```

Run the generated Worker locally with Wrangler:

```bash
pnpm preview:cloudflare
```

For local Worker preview with real room creation, provide these names in an
uncommitted `.dev.vars` file or exported shell environment:

```text
CLOUDFLARE_REALTIME_TURN_KEY_ID=
CLOUDFLARE_REALTIME_TURN_KEY_API_TOKEN=
CLOUDFLARE_REALTIME_TURN_TTL_SECONDS=
```

## Validation Commands

Run the required validation before handing off code or documentation changes:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm validate:cloudflare
pnpm smoke:worker
git diff --check
```

`pnpm validate` runs lint, typecheck, tests, and the Cloudflare dry-run
validation:

```bash
pnpm validate
```

Run the two-browser room harness against an already running Worker preview:

```bash
pnpm validate:multi-client -- --url http://127.0.0.1:8787
```

Without `--url`, the harness starts `pnpm preview:cloudflare` and uses
`http://127.0.0.1:8787`.

If Chrome is not in a standard location, set `CHROME_PATH` or pass `--chrome`:

```bash
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" pnpm validate:multi-client -- --url http://127.0.0.1:8787
```

Commands that write Worker secrets, deploy to Cloudflare, or prove real TURN
relay behavior require a Cloudflare account with the required services and
secrets. Local validation verifies the generated Worker config, command shape,
signaling route, Durable Object path, and placeholder-secret error path.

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
