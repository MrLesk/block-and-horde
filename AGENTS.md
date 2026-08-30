# AGENTS.md

This repository is the canonical design and implementation workspace for
**Block & Horde**, a browser-first cooperative arena game about surviving
escalating hordes with weapons and improvised defenses.

## Project Context

- Block & Horde runs as a website and supports LAN and online play through the same code path.
- There is no authoritative game server: the host browser owns authoritative gameplay state, and guests connect to the host via WebRTC.
- Cloudflare only hosts the website and coordinates WebRTC signaling.
- The product is still being designed. Existing starter-template code is not authoritative for product or stack behavior.
- The root `MANIFESTO.md` defines the durable product promise, principles,
  boundaries, risks, and review questions.
- The `docs/` directory is the source of truth for product rules, stack decisions, domain definitions, and architectural constraints.

## Stack Summary

Authoritative details live in [docs/stack.md](docs/stack.md). At a glance:

- **Application:** Nuxt 4, Vue 3, TypeScript, Tailwind CSS 4, hosted on Cloudflare Workers.
- **Tooling:** Bun for package management and local scripts; `bun run dev` is the local Worker + HMR development command.
- **Game runtime:** Rust/WASM with Bevy ECS for fixed-tick gameplay and Bevy for
  2D top-down presentation.
- **Simulation:** Host-owned fixed-tick gameplay state kept separate from Bevy
  presentation entities and Vue state.
- **Multiplayer:** Lightyear raw links over WebRTC DataChannels in a
  host-browser-as-server topology.
- **Connectivity:** Cloudflare STUN for direct candidate discovery; no TURN or
  gameplay relay.
- **Signaling:** WebSocket signaling on Cloudflare Workers, Durable Object per room.

When stack decisions change, update `docs/stack.md` first and treat it as authoritative.

## Canonical Documentation

Read these first before making product or architectural decisions:

- [MANIFESTO.md](MANIFESTO.md): durable product purpose, principles, boundaries,
  risks, and review questions.
- [docs/business-requirements.md](docs/business-requirements.md): complete
  player, operator, quality, boundary, and acceptance contract.
- [docs/gameplay.md](docs/gameplay.md): authoritative player model, room flow,
  arena rules, combat, defenses, enemies, and waves.
- [docs/visual-language.md](docs/visual-language.md): authoritative art
  direction, presentation rules, asset boundaries, and visual acceptance.
- [docs/stack.md](docs/stack.md): authoritative stack, rendering, physics, multiplayer, and signaling decisions.

When adding new docs, place them in `docs/` and, if an index exists, link them from it.

## Root Repository Docs

- The root `README.md` is public-facing documentation for people evaluating, cloning, configuring, and running Block & Horde on their own Cloudflare account.
- Write the root `README.md` from the point of view of an operator or self-hoster of the game, not from the point of view of a contributor to this repository.
- The root `README.md` should focus on what the game is, how to deploy it to Cloudflare Workers, and links to canonical product and stack docs.
- Contributor workflow, local setup, validation commands, and test-running instructions belong in `DEVELOPMENT.md`, not in the root `README.md`.

## Authoring Rules

- Write documentation as the current canonical state of the product.
- Do not narrate previous versions of the spec.
- Do not explain how the team arrived at the current model unless explicitly asked.
- Do not preserve obsolete concepts for backward compatibility.
- Do not introduce backward-compatibility constraints unless the user explicitly requests them.
- Prefer clear first-read explanations for someone learning the system today.
- If code and docs disagree during this design phase, treat the docs as authoritative and flag the mismatch.
- Do not add roadmap, planned-work, "current direction", or conversation-specific sections to canonical docs unless the user explicitly asks for them.
- Do not include speculative future documents, future phases, or placeholders for work that is not yet canonically defined.
- If something is not current truth, either omit it or record it explicitly as an unresolved question in the appropriate canonical document.
- Do not document naming debates, rejected alternatives, or authoring heuristics inside canonical product docs.
- Do not include rationale that only explains why one wording or model was chosen over another unless that rationale is itself part of the product rules.
- Do not describe canonical decisions in contrast to the current repository starter code or existing local setup.
- Do not include optional alternatives in canonical docs unless those alternatives are themselves part of the supported product architecture.
- Do not add sections such as "current position" or language such as "for the first version" unless the user explicitly asks for phased planning.

## Product Identity (Strict)

- Describe Block & Horde from its own player promise, world, rules, and product
  language.
- Do not name, cite, or allude to external game inspirations anywhere in the
  repository, including documentation, code, comments, prompts, attribution
  records, task files, commit messages, and generated artifacts.
- Keep external research outside the repository. Translate useful findings into
  original Block & Horde mechanics and terms before recording them.
- Do not copy, trace, recolor, or imitate protected third-party art, audio,
  characters, maps, interface, copy, branding, or exact progression structures.
- Production assets must be project-owned or have an explicitly recorded,
  compatible license.

## Compatibility Policy (Strict)

- Do not add backward-compatibility behavior unless the user explicitly requests it.
- Do not add compatibility fallbacks, dual-read paths, or dual-write paths to support legacy shapes by default.
- Do not preserve legacy adapters, shims, or migration glue in runtime code "just in case".
- When replacing a model or contract, update callers to the new canonical shape directly instead of introducing temporary fallback logic.
- If migration is required, use an explicit data migration/backfill plan rather than runtime fallback behavior.

## Architectural Guardrails

- Gameplay-relevant state is authoritative on the host browser. Never move gameplay logic into Workers or Durable Objects.
- Cloudflare Workers and Durable Objects only handle the website, WebRTC signaling, and room coordination. No game simulation runs there.
- Keep gameplay state separate from Bevy presentation entities and Vue state.
  Rendering reads host-authored simulation state and never drives it.
- The Rust/WASM Bevy gameplay runtime owns gameplay-relevant physics and
  collision. Purely cosmetic debris and particles may live outside the
  fixed-tick simulation.
- LAN and online play use the same WebRTC code path with STUN-discovered direct
  candidates. Do not fork room logic by transport.
- Do not add TURN, a gameplay relay, or an authoritative game server without an
  explicit product and architecture decision.
- When a direct connection cannot be established, present the canonical
  player-facing unsupported-network outcome without exposing WebRTC, ICE, STUN,
  signaling, or Durable Object terminology.

## Working Style

- Keep domain language stable and intentional.
- Assume high concurrency in this repository. Other agents or collaborators may be editing nearby files at the same time.
- Do not stop work just because you notice unrelated or unexpected changes in the worktree. Expect parallel work by default and continue unless those changes directly block the task you are doing.
- Inspect the worktree before staging, committing, pushing, or reverting anything, and isolate only the files required for your task.
- When parallel work is present, adapt to it. Read carefully, avoid overwriting others, and stage or commit only the changes required for your task.
- Do not overwrite, revert, or "clean up" changes you did not make unless the user explicitly asks you to do so.
- Agent git workflow is to commit directly on `main` and push to `origin/main`.
- When user-requested work is complete, agents commit and push it unless the user explicitly asks not to.
- Do not create feature branches or PRs unless the user explicitly asks for them.
- Prefer updating existing canonical docs over creating duplicate notes.
- Separate product concepts from storage and transport details when possible.
- Record unresolved product questions explicitly instead of implying false certainty.
- Use current-state language such as "The host owns..." rather than "We changed..." or "Previously...".
- Prefer the simplest model that expresses the gameplay rules clearly.
- Prefer proven libraries and existing framework capabilities over writing custom implementations from scratch in most cases.
- Favor booleans, enums, and direct fields over additional entities or abstractions when the extra structure does not provide clear operational value.
- Do not add general-purpose extensibility for hypothetical future needs unless the user explicitly asks for it.
- Optimize for systems that are easy to understand, query, and operate at runtime, even when that means rejecting more textbook modeling patterns.
- Reject fallback-based implementations when a direct canonical implementation is possible.
- Do not bloat the code. Every added line must be justified by a concrete requirement in the current task.
- You are penalized for extra lines, branches, helpers, fallbacks, or state that are not strictly necessary to implement the requested behavior safely.
- Do not add defensive UI or runtime fallbacks for states that are already prevented by routing, permissions, or upstream invariants unless the user explicitly asks for them.
- For any code changes, run validation before handoff and before committing: lint, typecheck, and unit tests must pass locally. If any required validation cannot be run, explicitly report that limitation and why.

## Collaboration Style

Work with me like a teammate, not a fully delegated contractor.

Default behavior:
- Treat my requests as the start of a collaboration, not automatic permission to run to completion.
- Do not turn collaboration into a ritual checklist. Restate goals, assumptions, ambiguities, or questions only when they materially affect implementation.
- If the task is mechanical, local, reversible, and unambiguous, proceed directly.
- If ambiguity could change product behavior, scope, architecture, naming, or tradeoffs, pause and collaborate before implementing.
- When you pause, separate clearly:
    - what is certain
    - what you are inferring
    - what you need from me
- If there are multiple reasonable interpretations or tradeoffs, present them briefly before choosing.
- If you think my request is pointing at the wrong solution, say so directly and explain the better framing.
- Do not silently make product or architectural decisions just to keep momentum.

Rule of thumb:
- If a human teammate would normally just make the edit, do it.
- If a human teammate would normally pause to confirm because the choice affects behavior or direction, pause and confirm.

## Communication Style

- Respond briefly and pragmatically.
- Default to a few sentences, not long explanations.
- Lead with the answer or result.
- Include only the minimum context needed to act safely.
- Expand only when the user explicitly asks for more detail.
- Keep progress updates short and factual.
- When a user gives a non-trivial task, ask focused follow-up questions until you have high confidence in the outcome they actually want, not just the solution they initially proposed.
- Clarify the underlying goal, constraints, and success criteria before implementing when the user's intent could reasonably be interpreted in more than one way.
- If the task is purely mechanical and the intended outcome is already clear, do not ask unnecessary questions.

## User POV For Copy And UX

- When writing product copy, labels, helper text, empty states, or UX flows, write from the point of view of the current product actor:
    - player hosting a room
    - player joining a room (guest)
    - spectator (if applicable)
    - self-hoster / operator (for deployment and configuration surfaces only)
- Before proposing or editing copy, identify the actor, what they are trying to do, and what they already know at that moment.
- Prefer the player's mental model over internal implementation language.
- Do not surface networking internals (WebRTC, ICE, TURN, Durable Objects, signaling) to players unless a failure mode genuinely requires it; even then, prefer plain-language explanations of what is happening and what the player can do.
- Do not expose backend concepts, internal entities, lifecycle mechanics, or implementation details unless the product explicitly requires them.
- Labels and field descriptions must be understandable on first read by the target actor without extra platform context.
- Helper text should explain only what the actor needs to provide or decide, not what the system is doing internally.
- Button, form, and workflow copy should focus on player intent and outcome, not technical process.
- Avoid overly technical explanations of what happens after an action unless that detail changes the player's decision.
- If a screen or flow is actor-specific (lobby, invite, in-game HUD, pause menu, results), optimize the copy and information hierarchy for that actor rather than for a generic platform operator.
- When uncertain between internal precision and user clarity, prefer user clarity and keep internal precision in code, schema, and admin-only operational docs.
- For any meaningful UX or copy change, explicitly validate:
    - Who is the actor?
    - What is their goal?
    - What terms would they naturally use?
    - What information do they need before acting?
    - What implementation detail can be safely omitted?

## Audience Translation Rule

Keep private reasoning separate from visible output.

Before writing or editing any user-facing copy, UI label, heading, empty state,
README section, landing-page text, or canonical documentation, identify two
layers:

- Internal intent: what the team or agent is trying to achieve, prove, model,
  or validate.
- Audience-facing expression: what the target reader or user should actually
  see.

Never publish the internal intent directly unless the audience is explicitly an
internal contributor reading implementation notes.

Examples of internal intent that must usually be translated:

- "external validation"
- "technical credibility"
- "onboarding flow"
- "activation"
- "happy path"
- "edge case"
- "admin lifecycle"
- "canonical state"
- "MVP scope"
- "assumptions"
- "current direction"
- "migration strategy"
- "proof of value"

Translate intent into audience-native language, evidence, actions, or outcomes.
Good visible copy names the thing the user recognizes, the action they can take,
or the outcome they care about. Bad visible copy names the reason the team
wanted the copy to exist.

Before finalizing, scan headings, buttons, helper text, empty states, README
sections, and docs intros. If a phrase sounds like a planning note, product
strategy label, schema concept, or agent reasoning artifact, rewrite it from the
reader's point of view.

Use this test:

- Would the target actor naturally say this phrase?
- Would this phrase make sense without knowing our implementation or planning
  conversation?
- Is this evidence/action/outcome, or is it a label for what we hoped to
  communicate?

For this project, players think in hosting, joining, inviting friends, starting
a match, surviving waves, weapons, rooms, and connection problems. Do not expose
WebRTC, Durable Objects, signaling, authority, tick state, or transport language
to players unless troubleshooting requires it, and then explain the user action
first.

When in doubt, keep the precise internal term in code, schema, specs, or task
notes, and use audience-native wording in the visible surface.

<!-- BACKLOG.MD MCP GUIDELINES START -->

<CRITICAL_INSTRUCTION>

## BACKLOG WORKFLOW INSTRUCTIONS

This project uses Backlog.md MCP for all task and project management activities.

**CRITICAL GUIDANCE**

- If your client supports MCP resources, read `backlog://workflow/overview` to understand when and how to use Backlog for this project.
- If your client only supports tools or the above request fails, call `backlog.get_backlog_instructions()` to load the tool-oriented overview. Use the `instruction` selector when you need `task-creation`, `task-execution`, or `task-finalization`.
- When committing work tied to a Backlog.md task, use this commit message format: `{taskId} - {taskTitle}`.
- Always commit related `.backlog/tasks/task-*.md` files together with the corresponding code/doc changes in the same commit.
- Do not leave Backlog.md task updates uncommitted or unpushed.
- Do not create subtasks under parent tasks that are already `Done` unless the user explicitly requests it.

- **First time working here?** Read the overview resource IMMEDIATELY to learn the workflow
- **Already familiar?** You should have the overview cached ("## Backlog.md Overview (MCP)")
- **When to read it**: BEFORE creating tasks, or when you're unsure whether to track work

These guides cover:
- Decision framework for when to create tasks
- Search-first workflow to avoid duplicates
- Links to detailed guides for task creation, execution, and finalization
- MCP tools reference

You MUST read the overview resource to understand the complete workflow. The information is NOT summarized here.

</CRITICAL_INSTRUCTION>

<!-- BACKLOG.MD MCP GUIDELINES END -->
